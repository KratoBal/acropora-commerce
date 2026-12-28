import type { OrderLocale } from "./order-locale"
import type { GiftCardPurchaseRecord, GiftCardPurchaseState, GiftCardPurchasePatch } from "../../modules/gift-card/service"
import type { GiftCardPurchase } from "./gift-card-purchase"
import type { PlainCaptureResult } from "./plain-stripe-capture"
import type { MailToSend } from "./webshop-mail/prepare"
import {
  renderGiftCardCodeMail,
  renderGiftCardDeliveredMail,
  renderGiftCardPurchasedMail,
} from "./webshop-mail/gift-card-mail"

/**
 * A BOUGHT GIFT CARD, FROM ITS ORDER TO THE RECIPIENT'S MAILBOX (card fc2b3d19, slice S2). One job runs every step, each from the
 * row's own state, so a crash anywhere is picked up by the next run:
 *
 *   1. record      every gift-card order of the last days gets its purchase row (once: the order is unique)
 *   2. capture     a `placed` row's card payment is captured AT ONCE (a gift card has no Kiszállítás to wait for), then `paid`;
 *                  nothing to capture (a canceled order) is `void`; a refused capture is tried again, then `capture_failed`
 *   3. confirm     the buyer's confirmation (no code in it), once the money is taken
 *   4. issue       at `send_at` (or at once) the card is made and the row is `issuing` in ONE transaction; the code is mailed and
 *                  kept nowhere. A mail that did not go disables the card and puts the row back to `paid`: the next try makes a NEW
 *                  card, so no live card exists whose code nobody holds
 *   5. notify      the buyer hears that the card went out (not when it went to the buyer)
 *
 * THE MAILS GO WITHOUT `render` (the built-in text), so the code never enters the mail outbox's stored facts, and the notification
 * module keeps no content. The OS's templates for them are a later step.
 *
 * WHETHER THE CODE MAIL WENT is read from the notification's own row (`mailDelivered`): Medusa's send throws on the provider's
 * failure, but a throw can also come after the provider's success, so a throw is checked against the row before the card is
 * disabled. Only `success` counts as sent: a mail whose fate is unknown makes a new card rather than leave a card nobody holds.
 */

/** How far back the job looks for gift-card orders without a purchase row. */
export const GIFT_CARD_ORDER_WINDOW_MS = 3 * 24 * 60 * 60 * 1000
/** An `issuing` row older than this lost its run (a crash between the card and the mail): it is looked at again. */
export const GIFT_CARD_ISSUE_CLAIM_MS = 10 * 60 * 1000
/** The waits between two tries of a capture or a code mail, then the last one repeats. */
export const GIFT_CARD_RETRY_MINUTES = [2, 4, 8, 15, 30, 60] as const
/** A capture refused this many times is given up (`capture_failed`) and reported. */
export const GIFT_CARD_CAPTURE_MAX_ATTEMPTS = 8
/** A bought card is valid for this many months from its order (Balázs). */
export const GIFT_CARD_VALID_MONTHS = 12

export type GiftCardPurchaseRow = {
  id: string
  order_id: string
  display_id: number | null
  state: GiftCardPurchaseState
  design_id: string
  amount: number
  message: string
  from_name: string
  buyer_email: string
  recipient_email: string | null
  to_self: boolean
  send_at: Date | null
  expires_at: Date
  gift_card_id: string | null
  issued_at: Date | null
  confirmed_at: Date | null
  notified_at: Date | null
  attempts: number
  next_attempt_at: Date | null
}

/** A gift-card order the job found, with the line's choices as S1 stored them (unchecked here: `purchaseOf` checks). */
export type GiftCardOrder = {
  order_id: string
  display_id: number | null
  email: string | null
  created_at: Date
  /** The gift-card line's `acropora_gift_card_purchase` metadata. */
  purchase: unknown
}

export type GiftCardRunOperations = {
  /** Orders created since `since` that carry a gift-card line and have no purchase row. */
  newOrders(since: Date): Promise<GiftCardOrder[]>
  record(input: GiftCardPurchaseRecord): Promise<boolean>
  /** The rows with something left to do: placed, paid, issuing, and sent ones whose buyer mails are not out. */
  open(): Promise<GiftCardPurchaseRow[]>
  capture(orderId: string): Promise<PlainCaptureResult>
  /** The order's language, for the three mails (Hungarian when it names none). */
  orderLocale(orderId: string): Promise<OrderLocale>
  /** The order was canceled: a paid card not yet issued is never issued (the refund is the staff's, as for any order). */
  orderCanceled(orderId: string): Promise<boolean>
  step(input: { id: string; from: GiftCardPurchaseState; to: GiftCardPurchaseState; patch?: GiftCardPurchasePatch }): Promise<boolean>
  issue(input: { id: string; now: Date }): Promise<{ gift_card_id: string; code: string; code_last4: string } | null>
  disableCard(giftCardId: string): Promise<void>
  /**
   * The design's picture for the code mail (slice S3), as an absolute https address; null: none, or not one a mail can show. An
   * inactive design is still found: the card was bought while it was on offer.
   */
  designImage(designId: string): Promise<string | null>
  /** A notification with this key went out (`success`). */
  mailDelivered(idempotencyKey: string): Promise<boolean>
  send(mail: MailToSend): Promise<void>
  /**
   * The job may take money: a Stripe TEST key, or the live switch (`giftCardCaptureAllowed`). Without it a placed row waits, so a
   * live key on a shop where gift cards were never let go live takes nothing.
   */
  captureAllowed: boolean
  /** The shop's mail channel is on: without it no card is issued (its code could not reach anyone). */
  mailOn: boolean
  /** The storefront's address, for the mail's "where to use it" line; null: the line names no address. */
  shopUrl: string | null
  now(): Date
}

export type GiftCardRunReport = {
  recorded: number
  /** Placed rows left waiting because the job may not take money here. */
  held: number
  captured: number
  sent: number
  voided: string[]
  failed: { id: string; step: string; error: string }[]
}

const errorText = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).replace(/\s+/g, " ").trim().slice(0, 500)

/** The wait after the `attempts`-th failure. */
export const retryAt = (now: Date, attempts: number): Date => {
  const minutes = GIFT_CARD_RETRY_MINUTES[Math.min(Math.max(attempts, 1), GIFT_CARD_RETRY_MINUTES.length) - 1]!
  return new Date(now.getTime() + minutes * 60 * 1000)
}

/** The same moment `months` later, in UTC; a day that month lacks falls back to its last day (31 Jan + 1 month = 28/29 Feb). */
export const addMonths = (date: Date, months: number): Date => {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  return new Date(
    Date.UTC(
      target.getUTCFullYear(),
      target.getUTCMonth(),
      Math.min(date.getUTCDate(), lastDay),
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds()
    )
  )
}

/**
 * THE ROW AN ORDER RECORDS, or why not. The line's metadata was checked when it was put in the cart (S1); here only its shape is
 * read again, so a row is never made from something the job cannot mail.
 */
export const purchaseOf = (order: GiftCardOrder): { ok: true; record: GiftCardPurchaseRecord } | { ok: false; reason: string } => {
  const p = order.purchase as Partial<GiftCardPurchase> | null | undefined
  const email = order.email?.trim().toLowerCase() ?? ""
  if (!email) return { ok: false, reason: "the order has no e-mail address" }
  if (!p || typeof p !== "object") return { ok: false, reason: "the gift-card line has no purchase data" }
  if (typeof p.amount !== "number" || !Number.isInteger(p.amount) || p.amount < 1)
    return { ok: false, reason: "the gift-card line's amount is not a whole number" }
  if (typeof p.design_id !== "string" || !p.design_id) return { ok: false, reason: "the gift-card line has no design" }
  const toSelf = p.to_self === true
  const recipient = typeof p.recipient_email === "string" ? p.recipient_email.trim().toLowerCase() : ""
  if (!toSelf && !recipient) return { ok: false, reason: "the gift-card line has no recipient" }
  const sendAt = typeof p.send_at === "string" && p.send_at ? new Date(p.send_at) : null
  if (sendAt && !Number.isFinite(sendAt.getTime())) return { ok: false, reason: "the gift-card line's send time is not a time" }
  return {
    ok: true,
    record: {
      order_id: order.order_id,
      display_id: order.display_id,
      design_id: p.design_id,
      amount: p.amount,
      message: typeof p.message === "string" ? p.message : "",
      from_name: typeof p.from_name === "string" ? p.from_name : "",
      buyer_email: email,
      recipient_email: toSelf ? null : recipient,
      to_self: toSelf,
      send_at: sendAt,
      expires_at: addMonths(order.created_at, GIFT_CARD_VALID_MONTHS),
    },
  }
}

export const giftCardCodeMailKey = (giftCardId: string) => `gift-card-code:${giftCardId}`
export const giftCardPurchasedMailKey = (purchaseId: string) => `gift-card-purchased:${purchaseId}`
export const giftCardDeliveredMailKey = (purchaseId: string) => `gift-card-delivered:${purchaseId}`

const due = (at: Date | null, now: Date) => !at || at.getTime() <= now.getTime()

export const runGiftCardPurchases = async (ops: GiftCardRunOperations): Promise<GiftCardRunReport> => {
  const report: GiftCardRunReport = { recorded: 0, held: 0, captured: 0, sent: 0, voided: [], failed: [] }
  const started = ops.now()

  // 1. RECORD
  for (const order of await ops.newOrders(new Date(started.getTime() - GIFT_CARD_ORDER_WINDOW_MS))) {
    const made = purchaseOf(order)
    if (!made.ok) {
      report.failed.push({ id: order.order_id, step: "record", error: made.reason })
      continue
    }
    try {
      if (await ops.record(made.record)) report.recorded++
    } catch (error) {
      report.failed.push({ id: order.order_id, step: "record", error: errorText(error) })
    }
  }

  for (const row of await ops.open()) {
    try {
      await advance(row, ops, report)
    } catch (error) {
      report.failed.push({ id: row.id, step: row.state, error: errorText(error) })
    }
  }
  return report
}

const advance = async (row: GiftCardPurchaseRow, ops: GiftCardRunOperations, report: GiftCardRunReport) => {
  let state = row.state
  const now = ops.now()

  // 2. CAPTURE
  if (state === "placed") {
    if (!ops.captureAllowed) {
      report.held++
      return
    }
    if (!due(row.next_attempt_at, now)) return
    let result: PlainCaptureResult
    try {
      result = await ops.capture(row.order_id)
    } catch (error) {
      const attempts = row.attempts + 1
      const giveUp = attempts >= GIFT_CARD_CAPTURE_MAX_ATTEMPTS
      await ops.step({
        id: row.id,
        from: "placed",
        to: giveUp ? "capture_failed" : "placed",
        patch: { attempts, next_attempt_at: giveUp ? null : retryAt(now, attempts), last_error: errorText(error) },
      })
      report.failed.push({ id: row.id, step: giveUp ? "capture_failed" : "capture", error: errorText(error) })
      return
    }
    if (result.captured || result.reason === "already_captured") {
      if (!(await ops.step({ id: row.id, from: "placed", to: "paid", patch: { captured_at: now, attempts: 0, next_attempt_at: null, last_error: null } })))
        return
      report.captured++
      state = "paid"
    } else {
      // a canceled order (its payment is gone), or no card payment at all: no money, no card
      await ops.step({ id: row.id, from: "placed", to: "void", patch: { last_error: `nothing to capture: ${result.reason}` } })
      report.voided.push(row.id)
      return
    }
  }

  if (!ops.mailOn) return
  // a failed read must not hold a card back: Hungarian, as for an order without a language
  const locale = await ops.orderLocale(row.order_id).catch(() => "hu" as const)

  // 3. CONFIRM (the buyer's receipt; it carries no code)
  if (!row.confirmed_at && (state === "paid" || state === "issuing" || state === "sent")) {
    const key = giftCardPurchasedMailKey(row.id)
    if (!(await ops.mailDelivered(key))) {
      await ops.send({
        to: row.buyer_email,
        template: "gift-card-purchased",
        idempotency_key: key,
        resource_id: row.order_id,
        content: renderGiftCardPurchasedMail({
          display_id: row.display_id,
          amount: row.amount,
          recipient_email: row.recipient_email,
          to_self: row.to_self,
          send_at: row.send_at,
          expires_at: row.expires_at,
          locale,
        }),
      })
    }
    await ops.step({ id: row.id, from: state, to: state, patch: { confirmed_at: now } })
  }

  // 4b. AN ISSUE THAT LOST ITS RUN: the mail went (its notification says so), or the card is given up and made again
  if (state === "issuing") {
    if (!row.issued_at || now.getTime() - row.issued_at.getTime() < GIFT_CARD_ISSUE_CLAIM_MS || !row.gift_card_id) return
    if (await ops.mailDelivered(giftCardCodeMailKey(row.gift_card_id))) {
      if (!(await ops.step({ id: row.id, from: "issuing", to: "sent", patch: { sent_at: now } }))) return
      report.sent++
      state = "sent"
    } else {
      await ops.disableCard(row.gift_card_id)
      const attempts = row.attempts + 1
      await ops.step({
        id: row.id,
        from: "issuing",
        to: "paid",
        patch: { gift_card_id: null, issued_at: null, attempts, next_attempt_at: retryAt(now, attempts), last_error: "the code mail's fate was unknown: the card was disabled" },
      })
      report.failed.push({ id: row.id, step: "issue", error: "the code mail's fate was unknown: the card was disabled" })
      return
    }
  }

  // 4. ISSUE AND MAIL THE CODE
  if (state === "paid") {
    if (!due(row.send_at, now) || !due(row.next_attempt_at, now)) return
    if (await ops.orderCanceled(row.order_id)) {
      await ops.step({ id: row.id, from: "paid", to: "void", patch: { last_error: "the order was canceled before the card was issued" } })
      report.voided.push(row.id)
      return
    }
    const issued = await ops.issue({ id: row.id, now })
    if (!issued) return
    const key = giftCardCodeMailKey(issued.gift_card_id)
    let delivered = false
    let failure = ""
    try {
      await ops.send({
        to: row.recipient_email ?? row.buyer_email,
        template: "gift-card-code",
        idempotency_key: key,
        resource_id: row.order_id,
        content: renderGiftCardCodeMail({
          amount: row.amount,
          code: issued.code,
          message: row.message,
          from_name: row.from_name,
          to_self: row.to_self,
          expires_at: row.expires_at,
          shop_url: ops.shopUrl,
          image_url: await ops.designImage(row.design_id).catch(() => null),
          locale,
        }),
      })
      delivered = true
    } catch (error) {
      failure = errorText(error)
      // a throw after the provider's success: the notification's row knows
      delivered = await ops.mailDelivered(key).catch(() => false)
    }
    if (!delivered) {
      await ops.disableCard(issued.gift_card_id)
      const attempts = row.attempts + 1
      await ops.step({
        id: row.id,
        from: "issuing",
        to: "paid",
        patch: { gift_card_id: null, issued_at: null, attempts, next_attempt_at: retryAt(now, attempts), last_error: failure },
      })
      report.failed.push({ id: row.id, step: "code_mail", error: failure })
      return
    }
    if (!(await ops.step({ id: row.id, from: "issuing", to: "sent", patch: { sent_at: now, attempts: 0, next_attempt_at: null, last_error: null } })))
      return
    report.sent++
    state = "sent"
  }

  // 5. NOTIFY THE BUYER
  if (state === "sent" && !row.to_self && !row.notified_at && row.recipient_email) {
    const key = giftCardDeliveredMailKey(row.id)
    if (!(await ops.mailDelivered(key))) {
      await ops.send({
        to: row.buyer_email,
        template: "gift-card-delivered",
        idempotency_key: key,
        resource_id: row.order_id,
        content: renderGiftCardDeliveredMail({ display_id: row.display_id, amount: row.amount, recipient_email: row.recipient_email, locale }),
      })
    }
    await ops.step({ id: row.id, from: "sent", to: "sent", patch: { notified_at: now } })
  }
}
