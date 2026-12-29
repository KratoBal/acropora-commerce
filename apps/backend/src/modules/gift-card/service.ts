import { Context } from "@medusajs/framework/types"
import {
  generateEntityId,
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils"

import { giftCardCodeHash, newGiftCardCode, normalizeGiftCardCode } from "./code"
import { refundAmountOf } from "./refund-amount"
import GiftCard from "./models/gift-card"
import GiftCardDesign from "./models/gift-card-design"
import GiftCardPurchase from "./models/gift-card-purchase"
import GiftCardTransaction from "./models/gift-card-transaction"

export type GiftCardIssue = {
  /** Whole units of the currency (forint), at least 1. */
  amount: number
  currency_code?: string
  expires_at?: Date | null
  recipient_email?: string | null
  note?: string | null
  issued_by?: string | null
  /** `sale`: bought in the shop, with its order (slice S2). */
  source?: "sale" | null
  order_id?: string | null
}

/** A purchase as the order recorded it (slice S2); the states are the model's. */
export type GiftCardPurchaseRecord = {
  order_id: string
  display_id: number | null
  design_id: string
  amount: number
  message: string
  from_name: string
  buyer_email: string
  recipient_email: string | null
  to_self: boolean
  send_at: Date | null
  expires_at: Date
}

export type GiftCardPurchaseState = "placed" | "paid" | "issuing" | "sent" | "void" | "capture_failed"

/** The fields a state step may set besides the state. */
export type GiftCardPurchasePatch = Partial<{
  gift_card_id: string | null
  captured_at: Date | null
  issued_at: Date | null
  sent_at: Date | null
  confirmed_at: Date | null
  notified_at: Date | null
  attempts: number
  next_attempt_at: Date | null
  last_error: string | null
}>

const PURCHASE_PATCH_COLUMNS = [
  "gift_card_id",
  "captured_at",
  "issued_at",
  "sent_at",
  "confirmed_at",
  "notified_at",
  "attempts",
  "next_attempt_at",
  "last_error",
] as const

export type GiftCardMovement = {
  gift_card_id: string
  /** Whole units, positive: the direction is the method's. */
  amount: number
  /** The cart the redemption completed; a refund names the same cart. */
  reference: string
}

export type GiftCardRefund = GiftCardMovement & {
  /** The refund event's own key (a return id, a cancellation): the same event repeated refunds once. */
  key: string
  /** Put back what is left of the redemption when that is less than `amount`, instead of refusing (`refundAmountOf`). */
  upToWhatIsLeft?: boolean
}

const wholePositive = (amount: number) => {
  if (!Number.isInteger(amount) || amount < 1)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "A gift card movement is a whole number, at least 1.")
}

/** What `recallPurchasedGiftCard` found and did. */
export type GiftCardRecall =
  | { action: "none" }
  | { action: "spent"; spent: number; code_last4: string }
  | { action: "recalled"; card_disabled: boolean }

/**
 * When the recall runs. `before_cancel`: the order still stands and its money is here, so a card already paid with is left alone and
 * stops the cancel. `after_cancel`: the money is back, so the card goes off whatever was paid with it (card 2f06b6cb).
 */
export type GiftCardRecallStage = "before_cancel" | "after_cancel"

/** The reason a recalled purchase carries. The first is written BEFORE the cancel, which can still stop, so it does not say "was". */
const RECALL_REASON: Record<GiftCardRecallStage, string> = {
  before_cancel: "recalled: the order is being canceled",
  after_cancel: "recalled: the order was canceled",
}

type Knex = {
  raw(sql: string, bindings?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>
}

/**
 * GIFT CARDS (card 495c0007): issue, look up by code, redeem at a cart's completion, refund to it, disable.
 *
 * A BALANCE ONLY MOVES IN ONE SQL STATEMENT, with its ledger row, in the caller's transaction:
 * `balance = balance - amount ... where balance >= amount and active and not expired`, after the card's row is
 * locked. Two checkouts spending one card cannot both pass, and no ORM entity holds a stale balance to flush back
 * (#811: the ORM wrote an insert before an update in one transaction). A redeem repeated for the same cart, or a
 * refund repeated under the same key, finds its ledger row and does nothing a second time.
 */
/** One design as the OS writes it (slice S3); the list's order is the page's. */
export type GiftCardDesignInput = { slug: string; name_hu: string; name_en: string; image_url: string | null }

class GiftCardModuleService extends MedusaService({ GiftCard, GiftCardTransaction, GiftCardPurchase, GiftCardDesign }) {
  /** Issues a card; the answer is the ONLY place its full code appears. */
  @InjectManager()
  async issueGiftCard(input: GiftCardIssue, @MedusaContext() sharedContext: Context = {}) {
    return await this.issueGiftCard_(input, sharedContext)
  }

  @InjectTransactionManager()
  protected async issueGiftCard_(input: GiftCardIssue, @MedusaContext() sharedContext: Context = {}) {
    if (!Number.isInteger(input.amount) || input.amount < 1)
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "A gift card's amount is a whole number, at least 1.")
    const code = newGiftCardCode()
    const normalized = normalizeGiftCardCode(code)!
    const giftCard = await this.createGiftCards(
      {
        code_hash: giftCardCodeHash(normalized),
        code_last4: normalized.slice(-4),
        currency_code: input.currency_code ?? "huf",
        initial_amount: input.amount,
        balance: input.amount,
        status: "active",
        expires_at: input.expires_at ?? null,
        recipient_email: input.recipient_email ?? null,
        note: input.note ?? null,
        issued_by: input.issued_by ?? null,
        source: input.source ?? null,
        order_id: input.order_id ?? null,
      },
      sharedContext
    )
    await this.createGiftCardTransactions(
      {
        gift_card_id: giftCard.id,
        kind: "issue",
        amount: input.amount,
        balance_after: input.amount,
        reference: null,
        note: input.note ?? null,
      },
      sharedContext
    )
    return { gift_card: giftCard, code }
  }

  /** The card a typed code names, or null (a malformed code is null too: no hint which). */
  @InjectManager()
  async retrieveGiftCardByCode(code: string, @MedusaContext() sharedContext: Context = {}) {
    const normalized = normalizeGiftCardCode(code)
    if (!normalized) return null
    const [card] = await this.listGiftCards({ code_hash: giftCardCodeHash(normalized) }, { take: 1 }, sharedContext)
    return card ?? null
  }

  /** Takes `amount` off the card for the cart being completed; refused when the card cannot pay it. Once per card and cart. */
  @InjectManager()
  async redeemGiftCard(input: GiftCardMovement, @MedusaContext() sharedContext: Context = {}) {
    return await this.redeem_(input, sharedContext)
  }

  /**
   * Puts `amount` back on the card for a cart it paid (a return, a cancellation). Tied to that redemption: refused
   * without one on the same card and cart, and refused when the refunds together would exceed it, so a refund
   * cannot make money (barracuda, #813). `key` names the refund event: the same event repeated refunds once, a
   * second partial return refunds again.
   */
  @InjectManager()
  async refundGiftCard(input: GiftCardRefund, @MedusaContext() sharedContext: Context = {}) {
    return await this.refund_(input, sharedContext)
  }

  /**
   * UNDOES A REDEMPTION whose cart completion was rolled back (the complete-cart hook's compensation): the amount goes
   * back and the redeem row is soft-deleted, so a retry of the same cart can redeem again; a `void` ledger row keeps
   * the history. A refund would not do here: it leaves the redeem row, and the retry would find it, take nothing, and
   * let the cart's credit line pay with money the card no longer gave. Nothing to undo is a no-op; a redemption with
   * refunds against it is not voided (that order exists).
   */
  @InjectManager()
  async voidGiftCardRedemption(
    input: { gift_card_id: string; reference: string },
    @MedusaContext() sharedContext: Context = {}
  ) {
    return await this.void_(input, sharedContext)
  }

  @InjectTransactionManager()
  protected async void_(
    input: { gift_card_id: string; reference: string },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ balance: number | null; voided: boolean }> {
    const knex = await this.lockedCard(input.gift_card_id, sharedContext.transactionManager)
    const redeemed = await knex.raw(
      `select id, -amount as amount from gift_card_transaction
       where gift_card_id = ? and kind = 'redeem' and reference = ? and deleted_at is null`,
      [input.gift_card_id, input.reference]
    )
    if (!redeemed.rows.length) return { balance: null, voided: false }
    const refunded = await knex.raw(
      `select count(*) as n from gift_card_transaction
       where gift_card_id = ? and kind = 'refund' and reference = ? and deleted_at is null`,
      [input.gift_card_id, input.reference]
    )
    if (Number(refunded.rows[0]!.n) > 0)
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Ez a beváltás már részben visszatérült, nem vonható vissza."
      )
    const amount = Number(redeemed.rows[0]!.amount)
    const updated = await knex.raw(
      `update gift_card set balance = balance + ?, updated_at = now() where id = ? returning balance`,
      [amount, input.gift_card_id]
    )
    await knex.raw(`update gift_card_transaction set deleted_at = now() where id = ?`, [redeemed.rows[0]!.id])
    const balance = Number(updated.rows[0]!.balance)
    await this.ledger(knex, {
      gift_card_id: input.gift_card_id,
      kind: "void",
      amount,
      balance_after: balance,
      reference: input.reference,
      idempotency_key: null,
    })
    return { balance, voided: true }
  }

  /** The caller's transaction, with the card's row locked: one balance move per card at a time. */
  private async lockedCard(id: string, transactionManager: unknown): Promise<Knex> {
    const knex = (
      transactionManager as { getTransactionContext(): Knex | undefined } | undefined
    )?.getTransactionContext()
    if (!knex)
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "A gift card balance moves only inside a transaction."
      )
    const card = await knex.raw(
      `select id from gift_card where id = ? and deleted_at is null for update`,
      [id]
    )
    if (!card.rows.length)
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Nincs ilyen ajándékkártya.")
    return knex
  }

  @InjectTransactionManager()
  protected async redeem_(
    input: GiftCardMovement,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ balance: number; repeated: boolean }> {
    wholePositive(input.amount)
    const knex = await this.lockedCard(input.gift_card_id, sharedContext.transactionManager)
    const done = await knex.raw(
      `select id, -amount as amount, balance_after from gift_card_transaction
       where gift_card_id = ? and kind = 'redeem' and reference = ? and deleted_at is null`,
      [input.gift_card_id, input.reference]
    )
    if (done.rows.length) {
      const earlier = done.rows[0]!
      if (Number(earlier.amount) === input.amount)
        return { balance: Number(earlier.balance_after), repeated: true }
      // AN EARLIER REDEMPTION OF ANOTHER AMOUNT for the same cart (barracuda, #818): a completion took X, died before its
      // compensation, and the cart's credit was capped to Y since. Taking nothing now would let the order carry Y while
      // X left the card, and a cancellation would give back only Y. Under the lock: give X back (the void), then take Y.
      // Not once a refund was made against it: that order exists.
      const refunded = await knex.raw(
        `select count(*) as n from gift_card_transaction
         where gift_card_id = ? and kind = 'refund' and reference = ? and deleted_at is null`,
        [input.gift_card_id, input.reference]
      )
      if (Number(refunded.rows[0]!.n) > 0)
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "Erre a kosárra már volt visszatérített beváltás, más összeggel nem váltható be újra."
        )
      const back = await knex.raw(
        `update gift_card set balance = balance + ?, updated_at = now() where id = ? returning balance`,
        [Number(earlier.amount), input.gift_card_id]
      )
      await knex.raw(`update gift_card_transaction set deleted_at = now() where id = ?`, [earlier.id])
      await this.ledger(knex, {
        gift_card_id: input.gift_card_id,
        kind: "void",
        amount: Number(earlier.amount),
        balance_after: Number(back.rows[0]!.balance),
        reference: input.reference,
        idempotency_key: null,
      })
    }
    const updated = await knex.raw(
      `update gift_card set balance = balance - ?, updated_at = now()
       where id = ? and deleted_at is null and status = 'active' and balance >= ?
         and (expires_at is null or expires_at > now())
       returning balance`,
      [input.amount, input.gift_card_id, input.amount]
    )
    if (!updated.rows.length)
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Az ajándékkártya nem fedezi ezt az összeget, nem aktív, vagy lejárt."
      )
    const balance = Number(updated.rows[0]!.balance)
    await this.ledger(knex, {
      gift_card_id: input.gift_card_id,
      kind: "redeem",
      amount: -input.amount,
      balance_after: balance,
      reference: input.reference,
      idempotency_key: null,
    })
    return { balance, repeated: false }
  }

  @InjectTransactionManager()
  protected async refund_(
    input: GiftCardRefund,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ balance: number; repeated: boolean; refunded: number }> {
    wholePositive(input.amount)
    if (!input.key?.trim())
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "A refund needs its own key.")
    const knex = await this.lockedCard(input.gift_card_id, sharedContext.transactionManager)
    const done = await knex.raw(
      `select gift_card_id, amount, balance_after from gift_card_transaction
       where idempotency_key = ? and deleted_at is null`,
      [input.key]
    )
    if (done.rows.length) {
      if (done.rows[0]!.gift_card_id !== input.gift_card_id)
        throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Ez a visszatérítés-kulcs egy másik kártyához tartozik.")
      return { balance: Number(done.rows[0]!.balance_after), repeated: true, refunded: Number(done.rows[0]!.amount) }
    }
    const redeemed = await knex.raw(
      `select -amount as amount from gift_card_transaction
       where gift_card_id = ? and kind = 'redeem' and reference = ? and deleted_at is null`,
      [input.gift_card_id, input.reference]
    )
    if (!redeemed.rows.length)
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Erről a kártyáról erre a kosárra nem volt beváltás, nincs mit visszatéríteni."
      )
    const refunded = await knex.raw(
      `select coalesce(sum(amount), 0) as amount from gift_card_transaction
       where gift_card_id = ? and kind = 'refund' and reference = ? and deleted_at is null`,
      [input.gift_card_id, input.reference]
    )
    const amount = refundAmountOf({
      requested: input.amount,
      redeemed: Number(redeemed.rows[0]!.amount),
      refunded: Number(refunded.rows[0]!.amount),
      upToWhatIsLeft: input.upToWhatIsLeft,
    })
    // nothing left to give back: no ledger row, the balance as it is
    if (amount === 0) {
      const card = await knex.raw(`select balance from gift_card where id = ?`, [input.gift_card_id])
      return { balance: Number(card.rows[0]!.balance), repeated: false, refunded: 0 }
    }
    const updated = await knex.raw(
      `update gift_card set balance = balance + ?, updated_at = now() where id = ? returning balance`,
      [amount, input.gift_card_id]
    )
    const balance = Number(updated.rows[0]!.balance)
    await this.ledger(knex, {
      gift_card_id: input.gift_card_id,
      kind: "refund",
      amount,
      balance_after: balance,
      reference: input.reference,
      idempotency_key: input.key,
    })
    return { balance, repeated: false, refunded: amount }
  }

  private async ledger(
    knex: Knex,
    row: {
      gift_card_id: string
      kind: "redeem" | "refund" | "void"
      amount: number
      balance_after: number
      reference: string
      idempotency_key: string | null
    }
  ) {
    await knex.raw(
      `insert into gift_card_transaction
         (id, gift_card_id, kind, amount, balance_after, reference, idempotency_key, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, now(), now())`,
      [
        generateEntityId(undefined, "gctx"),
        row.gift_card_id,
        row.kind,
        row.amount,
        row.balance_after,
        row.reference,
        row.idempotency_key,
      ]
    )
  }

  /**
   * RECORDS A SHOP PURCHASE FROM ITS ORDER (slice S2), once per order: a second call for the same order does nothing and says so
   * (`false`), so the job and a retry can both try.
   */
  @InjectManager()
  async recordGiftCardPurchase(input: GiftCardPurchaseRecord, @MedusaContext() sharedContext: Context = {}) {
    return await this.record_(input, sharedContext)
  }

  @InjectTransactionManager()
  protected async record_(input: GiftCardPurchaseRecord, @MedusaContext() sharedContext: Context = {}): Promise<boolean> {
    wholePositive(input.amount)
    const knex = this.transaction(sharedContext.transactionManager)
    const inserted = await knex.raw(
      `insert into gift_card_purchase
         (id, order_id, display_id, state, design_id, amount, currency_code, message, from_name, buyer_email, recipient_email,
          to_self, send_at, expires_at, attempts, created_at, updated_at)
       values (?, ?, ?, 'placed', ?, ?, 'huf', ?, ?, ?, ?, ?, ?, ?, 0, now(), now())
       on conflict (order_id) where deleted_at is null do nothing
       returning id`,
      [
        generateEntityId(undefined, "gcpur"),
        input.order_id,
        input.display_id,
        input.design_id,
        input.amount,
        input.message,
        input.from_name,
        input.buyer_email,
        input.recipient_email,
        input.to_self,
        input.send_at,
        input.expires_at,
      ]
    )
    return inserted.rows.length > 0
  }

  /**
   * ONE STATE STEP OF A PURCHASE, only from the state the caller saw: `false` when the row moved meanwhile (another run took it),
   * so two runs never both act on one purchase.
   */
  @InjectManager()
  async stepGiftCardPurchase(
    input: { id: string; from: GiftCardPurchaseState; to: GiftCardPurchaseState; patch?: GiftCardPurchasePatch },
    @MedusaContext() sharedContext: Context = {}
  ) {
    return await this.step_(input, sharedContext)
  }

  @InjectTransactionManager()
  protected async step_(
    input: { id: string; from: GiftCardPurchaseState; to: GiftCardPurchaseState; patch?: GiftCardPurchasePatch },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    const knex = this.transaction(sharedContext.transactionManager)
    const set = PURCHASE_PATCH_COLUMNS.filter((column) => input.patch && column in input.patch)
    const updated = await knex.raw(
      `update gift_card_purchase set state = ?, ${set.map((column) => `"${column}" = ?, `).join("")}updated_at = now()
       where id = ? and state = ? and deleted_at is null returning id`,
      [input.to, ...set.map((column) => input.patch![column] ?? null), input.id, input.from]
    )
    return updated.rows.length > 0
  }

  /**
   * ISSUES THE CARD OF A PAID PURCHASE, in one transaction with the step to `issuing`: the row is taken only from `paid`, the card and
   * its ledger row are written, and the purchase names the card. `null`: the row was not `paid` any more (another run took it). The
   * answer is the only place the code appears; the caller mails it and keeps it nowhere.
   */
  @InjectManager()
  async issueGiftCardForPurchase(input: { id: string; now: Date }, @MedusaContext() sharedContext: Context = {}) {
    return await this.issueForPurchase_(input, sharedContext)
  }

  @InjectTransactionManager()
  protected async issueForPurchase_(
    input: { id: string; now: Date },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ gift_card_id: string; code: string; code_last4: string } | null> {
    const knex = this.transaction(sharedContext.transactionManager)
    const taken = await knex.raw(
      `update gift_card_purchase set state = 'issuing', issued_at = ?, updated_at = now()
       where id = ? and state = 'paid' and deleted_at is null
       returning order_id, amount, currency_code, recipient_email, buyer_email, expires_at, display_id`,
      [input.now, input.id]
    )
    const purchase = taken.rows[0]
    if (!purchase) return null
    const amount = Number(purchase.amount)
    wholePositive(amount)
    const code = newGiftCardCode()
    const normalized = normalizeGiftCardCode(code)!
    const giftCardId = generateEntityId(undefined, "gcard")
    const note = `Webshop${purchase.display_id !== null && purchase.display_id !== undefined ? ` #${purchase.display_id}` : ""}`
    await knex.raw(
      `insert into gift_card
         (id, code_hash, code_last4, currency_code, initial_amount, balance, status, expires_at, recipient_email, note, issued_by,
          source, order_id, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, null, 'sale', ?, now(), now())`,
      [
        giftCardId,
        giftCardCodeHash(normalized),
        normalized.slice(-4),
        purchase.currency_code,
        amount,
        amount,
        purchase.expires_at,
        purchase.recipient_email ?? purchase.buyer_email,
        note,
        purchase.order_id,
      ]
    )
    await knex.raw(
      `insert into gift_card_transaction
         (id, gift_card_id, kind, amount, balance_after, reference, idempotency_key, note, created_at, updated_at)
       values (?, ?, 'issue', ?, ?, ?, null, ?, now(), now())`,
      [generateEntityId(undefined, "gctx"), giftCardId, amount, amount, purchase.order_id, note]
    )
    await knex.raw(`update gift_card_purchase set gift_card_id = ?, updated_at = now() where id = ?`, [giftCardId, input.id])
    return { gift_card_id: giftCardId, code, code_last4: normalized.slice(-4) }
  }

  /**
   * THE CARD SOLD BY AN ORDER IS TAKEN BACK, before that order's money is refunded (card 2b58b824; measured on the test shop
   * 2026-12-28: the refund went, the issued card kept its 5 000 Ft and could still pay). One transaction, the purchase's row and then
   * the card's row locked, so a checkout paying with the card (it locks the same row) is either before this and counts as spent, or
   * after it and finds the card disabled.
   *
   *   none      the order sold no gift card
   *   spent     something was paid with it. Before the cancel NOTHING changes here, and the caller must not refund; after it the card
   *             is disabled all the same, and the caller names the amount
   *   recalled  the card (if one was issued) is disabled, and the purchase is `void`, so the job issues and mails nothing more
   *
   * IT RUNS TWICE: before the refund, and once more after the cancellation (`order-canceled-sold-gift-card.ts`), because the first run
   * answers `none` for an order the job has not recorded yet, and the job could still issue its card until the order is canceled.
   *
   * A repeat answers the same. A redemption that was given back in full counts as not spent: the balance says so.
   */
  @InjectManager()
  async recallPurchasedGiftCard(
    orderId: string,
    stage: GiftCardRecallStage = "before_cancel",
    @MedusaContext() sharedContext: Context = {}
  ) {
    return await this.recall_(orderId, stage, sharedContext)
  }

  @InjectTransactionManager()
  protected async recall_(
    orderId: string,
    stage: GiftCardRecallStage,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<GiftCardRecall> {
    const knex = this.transaction(sharedContext.transactionManager)
    const purchases = await knex.raw(
      `select id, gift_card_id from gift_card_purchase where order_id = ? and deleted_at is null for update`,
      [orderId]
    )
    const purchase = purchases.rows[0]
    if (!purchase) return { action: "none" }
    let paidWith: GiftCardRecall | null = null
    if (purchase.gift_card_id) {
      const cards = await knex.raw(
        `select initial_amount, balance, code_last4 from gift_card where id = ? and deleted_at is null for update`,
        [purchase.gift_card_id]
      )
      const card = cards.rows[0]
      const spent = card ? Number(card.initial_amount) - Number(card.balance) : 0
      if (card && spent > 0) paidWith = { action: "spent", spent, code_last4: String(card.code_last4) }
      if (paidWith && stage === "before_cancel") return paidWith
      await knex.raw(`update gift_card set status = 'disabled', updated_at = now() where id = ?`, [purchase.gift_card_id])
    }
    await knex.raw(
      `update gift_card_purchase set state = 'void', next_attempt_at = null, last_error = ?, updated_at = now()
       where id = ? and (state <> 'void' or last_error = ?)`,
      [RECALL_REASON[stage], purchase.id, RECALL_REASON.before_cancel]
    )
    return paidWith ?? { action: "recalled", card_disabled: !!purchase.gift_card_id }
  }

  /**
   * THE DESIGNS AS THE OS WRITES THEM (slice S3), the whole list in one transaction: each named design is written (active, in the
   * list's order), and every design the list no longer names becomes inactive. None is deleted: a bought card keeps its design's
   * slug, and its mail still finds the picture.
   */
  @InjectManager()
  async replaceGiftCardDesigns(designs: GiftCardDesignInput[], @MedusaContext() sharedContext: Context = {}) {
    return await this.replaceDesigns_(designs, sharedContext)
  }

  @InjectTransactionManager()
  protected async replaceDesigns_(
    designs: GiftCardDesignInput[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const knex = this.transaction(sharedContext.transactionManager)
    for (const [sort, design] of designs.entries()) {
      await knex.raw(
        `insert into gift_card_design (id, slug, name_hu, name_en, image_url, sort, active, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, true, now(), now())
         on conflict (slug) where deleted_at is null do update
           set name_hu = excluded.name_hu, name_en = excluded.name_en, image_url = excluded.image_url, sort = excluded.sort,
               active = true, updated_at = now()`,
        [generateEntityId(undefined, "gcdes"), design.slug, design.name_hu, design.name_en, design.image_url, sort]
      )
    }
    const named = designs.map((design) => design.slug)
    await knex.raw(
      `update gift_card_design set active = false, updated_at = now()
       where deleted_at is null and active = true${named.length ? ` and slug not in (${named.map(() => "?").join(", ")})` : ""}`,
      named
    )
  }

  /** The caller's transaction for a raw statement. */
  private transaction(transactionManager: unknown): Knex {
    const knex = (
      transactionManager as { getTransactionContext(): Knex | undefined } | undefined
    )?.getTransactionContext()
    if (!knex)
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A gift card purchase moves only inside a transaction.")
    return knex
  }

  /** A disabled card cannot pay; its balance and ledger stay. */
  @InjectManager()
  async disableGiftCard(id: string, @MedusaContext() sharedContext: Context = {}) {
    return await this.updateGiftCards({ id, status: "disabled" }, sharedContext)
  }
}

export default GiftCardModuleService
