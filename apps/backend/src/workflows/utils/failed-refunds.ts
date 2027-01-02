import { handSettledAmount, openAmount, reopenedMark, withSettledParts, type HandRefundMark, type SettledPart } from "./hand-refund-mark"
import { errorText } from "./error-text"

/**
 * A CARD REFUND THAT FAILS LATER (card 909d3764). Stripe says "succeeded" at once, and the bank may send the money back afterwards.
 * MEASURED IN STRIPE TEST MODE 2026-12-29: order #1051's refund (33 490 Ft) turned `failed` (`expired_or_canceled_card`) within two hours,
 * the money was with us again, and the shop went on showing the order as refunded. Nothing listens for it: Medusa's Stripe provider
 * understands `payment_intent.*` events only.
 *
 * ONCE A DAY the shop asks Stripe about every card payment it refunded lately. THE MONEY DECIDES, not the word "failed": only when Stripe has
 * MORE of the payment than the shop thinks is anything wrong. A failed refund somebody has already made good at Stripe leaves nothing here.
 *
 *   - more money, and a failed or canceled refund AT STRIPE that is one of the shop's own, on an order that was CALLED OFF (canceled, or closed
 *     as unsuccessful): the order gets the hand-refund mark the OS already shows ("Kézi visszatérítés kell"), and the shop's refund record
 *     stops counting;
 *   - the same on a LIVE order: a NOTE only, which the OS shows among the orders that need someone's eyes (`order-attention.ts`). No mark, no
 *     amount asked for, no record changed (acrobot 85514): a live order's money goes on moving (a new refund, a capture, a call-off), and a
 *     mark on it opened two ways of paying the customer twice (barracuda 85511). Called off later, the next round marks it, and the mark says
 *     that this was told before: the money may have gone back by bank transfer since;
 *   - a refund STILL WAITING at Stripe (card 2525e000), on any order: it is listed on the order for as long as it waits (`PENDING_REFUNDS_KEY`).
 *     The shop's own record calls it done the moment Stripe took the request, and the customer has nothing yet;
 *   - a failed refund that money sent back by hand COVERS UP (`hidden` below), on a live or a called-off order: a note with `covered: true`,
 *     no amount asked for. The shop cannot tell whether that money made this failure good; a person looks in Stripe (card a8daad20);
 *   - more money, and no such refund: an error line for a person, nothing is written (acrobot 85488: the difference can have another cause);
 *   - Stripe silent: nothing is written about that payment, and the summary says how many were not seen.
 *
 * NO MONEY MOVES AND NO MAIL GOES. THE MARK IS WRITTEN BEFORE THE RECORD: until the record is written off the difference is still there, so a
 * round cut in half is finished by the next one, and the refund's id on the mark keeps its amount from being added twice.
 */

/** On a live order's metadata: the failed card refunds nobody has put right yet. */
export const FAILED_REFUND_NOTES_KEY = "card_refunds_sent_back"

/**
 * On an order's metadata: the card refunds Stripe has taken but not sent yet. Mostly because its balance does not cover them: topping the
 * balance up sends them. MONEY MUST NOT GO BY HAND MEANWHILE: a card refund can be stopped only in its first half hour or so, and the
 * customer would have it twice (barracuda 89847). Nobody settles this list; the daily round empties it when the refund went or failed.
 */
export const PENDING_REFUNDS_KEY = "card_refunds_pending"

export type PendingRefund = {
  /** The key of the entry: a refund started in Stripe's dashboard has no record of the shop. */
  stripe_id: string
  refund_id: string | null
  payment_id: string
  amount: number
  shared: boolean
  /** When it was started, by Stripe. */
  since: string
  /** Stripe's own word for why it waits (`insufficient_funds`), when the answer has one. */
  reason?: string
}

/**
 * How far back a refund is asked about. Stripe: a bank that cannot take a refund sends it back within "up to 30 days"
 * (docs.stripe.com/refunds, read 2026-12-29). A refund that first waits for money on an empty Stripe balance fails later than that (about 45
 * days by our own note, not re-read in the documentation), and an empty balance is a real case for a shop that has just opened: hence 90.
 * WHAT IS LOST BEYOND IT: a refund failing later than this is not noticed here, the order goes on reading as refunded; Stripe's own e-mail to
 * the account and its balance are then the only sign. A failure NOTED on a live order is looked at for as long as the note is there, a refund listed as waiting for as long as it is listed.
 */
export const FAILED_REFUND_LOOK_BACK_DAYS = 90

/** After this many unanswered payments in a row Stripe is taken as down: the rest are not asked, only counted. */
export const SILENT_IN_A_ROW = 3

export type ShopRefund = { id: string; amount: number; createdAt: number }

/** One card payment as the shop knows it. */
export type RefundedPayment = {
  id: string
  orderId: string
  intentId: string
  /** The intent carries both orders of a mixed cart. */
  shared: boolean
  /** Captured minus refunded, in the shop's records. */
  outstanding: number
  refunds: ShopRefund[]
  /** The refunds of this payment that are noted on its order as failed. */
  noted: string[]
  /** The refunds AT STRIPE that are listed on its order as waiting. */
  waiting?: string[]
  /** The refunds AT STRIPE whose failure is on the order's mark and off the shop's records: their story is over. */
  writtenOff?: string[]
  /** The refunds AT STRIPE that are looked for first when several could be the missing one: `lookedForFirst`. */
  first?: string[]
  /** Which record a failure at Stripe was told to belong to, by the refund's id at Stripe: `toldPairs`. */
  told?: Record<string, string>
  /** What a person sent back by hand on its order; the shop's records do not have it, Stripe may (a refund started in its dashboard). */
  handSettled: number
}

/**
 * How a person put a noted refund right (card a8daad20). The answers differ once the order is called off, and in whether they can turn out wrong:
 *   transferred      sent by bank transfer: the shop does not see it, so it is taken off what is asked for;
 *   at_stripe        sent back at Stripe, to the same card that returned the first: the shop SEES it on Stripe's balance, so it is never taken off,
 *                    and if that one fails too the settlement is refuted and the note speaks again (barracuda 86243). Not for a shared payment:
 *                    the shop could not tell whose money it was;
 *   in_shop          refunded again in the shop admin: the shop's records have it already;
 *   customer_has_it  nothing was sent now, the customer has the money; only for a covered refund, or one a person has sent once already.
 */
export const NOTE_SETTLED_HOW = ["transferred", "at_stripe", "in_shop", "customer_has_it"] as const
export type NoteSettlement = {
  how: (typeof NOTE_SETTLED_HOW)[number]
  amount: number
  at: string
  by: string
  reason: string
}

export type FailedRefundNote = {
  refund_id: string
  stripe_id: string
  payment_id: string
  amount: number
  /** On a mixed cart's intent a refund started at Stripe cannot be told apart from the other order's: the money goes back by bank transfer. */
  shared: boolean
  at: string
  /** Money sent back by hand covers it up: whether the customer has THIS refund is not known. Missing: written before card a8daad20. */
  covered?: boolean
  settled?: NoteSettlement
  /** Settlements of the other state (`covered` turned since): the note speaks again, the money that was sent is not forgotten. */
  settled_before?: NoteSettlement[]
  /** When Stripe first showed the money gone back although a person had settled it: it is said once. */
  even_at_stripe?: string
}

/**
 * What a person transferred of this refund, as parts of a hand-refund mark. The last transfer only: another one is sent because the bank returned
 * the one before, and counting both would keep the customer's money at a call-off.
 */
export const sentParts = (note: FailedRefundNote | undefined): SettledPart[] =>
  [...(note?.settled_before ?? []), ...(note?.settled ? [note.settled] : [])]
    .filter((settled) => settled.how === "transferred")
    .slice(-1)
    .map((settled) => ({ amount: settled.amount, settled_at: settled.at, settled_by: settled.by, settled_note: settled.reason }))

/** The order as it stands, read inside its payment lock. */
export type FailedRefundOrder = {
  calledOff: boolean
  /** Of all its payments. */
  captured: number
  refunds: { id: string; amount: number }[]
  mark: unknown
  notes: FailedRefundNote[]
  pending?: PendingRefund[]
}

export type StripeRefundFacts = {
  id: string
  amount: number
  /** `failed` or `canceled` at Stripe: this money did not go. */
  failed: boolean
  /** Taken by Stripe, not sent yet. */
  pending?: boolean
  reason?: string
  createdAt: number
  /** On a mixed cart's refund: the Medusa payment and the Medusa refund it belongs to. */
  payment: string | null
  record: string | null
}

/** The payment's intent at Stripe, in major units. */
export type StripeRefundView = {
  /** This payment's own part of what was taken (the whole, unless a mixed cart shares the intent). */
  taken: number
  /** The hold's part that was never taken; Stripe counts it as refunded. */
  released: number
  /** Everything Stripe counts as refunded on the charge, the released part too. A failed refund is not in it. */
  refunded: number
  refunds: StripeRefundFacts[]
}

export type FailedRefund = { refundId: string; stripeId: string; amount: number }
export type FailedRefundFinding = {
  failed: FailedRefund[]
  unexplained: number
  /**
   * Failed refunds that money sent back by hand covers up, so that Stripe does not have more than the shop thinks: a refund started at Stripe
   * on a mixed cart's payment (whose money that was is not known), or a hand settlement of this order (it may have gone through Stripe, and
   * then this failure is not made good; or by bank transfer, and then it is). Never marked, only noted as covered.
   */
  hidden: FailedRefund[]
}

/** Money is compared to the half unit: the forint has no smaller one. */
const NOTHING = 0.5
const total = (rows: readonly { amount: number }[]) => rows.reduce((sum, row) => sum + row.amount, 0)

export const findFailedRefunds = (payment: RefundedPayment, stripe: StripeRefundView): FailedRefundFinding => {
  const live = stripe.refunds.filter((refund) => !refund.failed)
  // refunds of the OTHER order of a mixed cart are not this payment's; one that names no payment may be anybody's, so it counts as this one's
  const nameless = Math.max(0, stripe.refunded - stripe.released - total(live.filter((refund) => refund.payment)))
  const here = stripe.taken - total(live.filter((refund) => refund.payment === payment.id)) - nameless
  let more = here - payment.outstanding

  const failed: FailedRefund[] = []
  const records = [...payment.refunds]
  // one written off before has no record any more: by its amount it would take a good refund for the failed one (barracuda 86183)
  const told = Object.fromEntries(Object.entries(payment.told ?? {}).filter(([, record]) => payment.refunds.some((row) => row.id === record)))
  const taken = new Set(Object.values(told))
  const fits = (row: ShopRefund, refund: StripeRefundFacts) => {
    const record = refund.record ?? told[refund.id]
    return record ? row.id === record : !taken.has(row.id) && Math.abs(row.amount - refund.amount) < NOTHING
  }
  const apart = (row: ShopRefund, refund: StripeRefundFacts) => Math.abs(row.createdAt - refund.createdAt)
  // a refund of the shop is made at Stripe within moments of its record; one a person made at Stripe has no record, and looks for one last
  const nearest = (refund: StripeRefundFacts) => Math.min(...payment.refunds.filter((row) => fits(row, refund)).map((row) => apart(row, refund)))
  const first = (refund: StripeRefundFacts) => !!payment.first?.includes(refund.id)
  const failures = stripe.refunds
    .filter((refund) => refund.failed && !payment.writtenOff?.includes(refund.id))
    .map((refund) => ({ refund, gap: nearest(refund) }))
    .sort((a, b) => Number(first(b.refund)) - Number(first(a.refund)) || (a.gap === b.gap ? 0 : a.gap - b.gap))
    .map(({ refund }) => refund)
  /** Is the record that of a refund that went through? */
  const wentThrough = (row: ShopRefund, refund: StripeRefundFacts) => !refund.record && live.some((other) => fits(row, other) && apart(row, other) < apart(row, refund))
  /** The shop's record of it, taken once: a mixed cart's refund names it; a plain one is known by its amount, the nearest in time if there are several. */
  const recordOf = (refund: StripeRefundFacts, from: readonly ShopRefund[]): ShopRefund | undefined =>
    from.filter((row) => fits(row, refund)).sort((a, b) => apart(a, refund) - apart(b, refund))[0]
  const take = (refund: StripeRefundFacts, from: readonly ShopRefund[] = records): ShopRefund | undefined => {
    const record = recordOf(refund, from)
    if (record) records.splice(records.indexOf(record), 1)
    return record
  }
  /*
    Here the AMOUNT is what counts, and it is always right. With two failures, money by hand covering part of it and a hand refund failing too, the
    record named may be a good refund's (barracuda 86243: 322 of 128 362 random pairs); refusing that record would lose part of the sum instead.
  */
  const unnamed: StripeRefundFacts[] = []
  /*
    FAILURES THAT ADD UP TO WHAT IS MISSING ARE THE MISSING ONES (barracuda 86386): with 1000 and 2000 failed and the 1000 sent again at Stripe,
    2000 is missing; taken one after the other the 1000 was named, and it could be sent twice. The first such group in the order above; if none
    adds up, one after the other as they come. Each needs a record of its own (barracuda 86434): a refund made at Stripe by hand that failed too
    fits the record of the one it stood for, and both of them do not count. Above twelve failures of one payment the groups are not tried.
  */
  const addingUp = (rows: readonly StripeRefundFacts[], left: number, free: readonly ShopRefund[]): StripeRefundFacts[] | null => {
    if (Math.abs(left) < NOTHING) return []
    if (!rows.length || left < 0) return null
    const [row, ...others] = rows
    const own = recordOf(row, free)
    const rest = own ? addingUp(others, left - row.amount, free.filter((record) => record !== own)) : null
    return rest ? [row, ...rest] : addingUp(others, left, free)
  }
  const recorded = failures.filter((refund) => Number.isFinite(nearest(refund)))
  const exact = recorded.length <= 12 ? addingUp(recorded, more, records) : null
  for (const refund of failures) {
    const missing = more > NOTHING && !(refund.amount - more > NOTHING) && (!exact || exact.includes(refund))
    const record = missing ? take(refund) : undefined
    if (!record) {
      unnamed.push(refund)
      continue
    }
    failed.push({ refundId: record.id, stripeId: refund.id, amount: record.amount })
    more -= record.amount
  }
  const hidden = !(payment.shared ? nameless > NOTHING : payment.handSettled > NOTHING)
    ? []
    : unnamed.flatMap((refund): FailedRefund[] => {
        const record = payment.shared && (refund.payment !== payment.id || !refund.record) ? undefined : take(refund, records.filter((row) => !wentThrough(row, refund)))
        return record ? [{ refundId: record.id, stripeId: refund.id, amount: record.amount }] : []
      })
  return { failed, unexplained: more > NOTHING ? Math.round(more * 100) / 100 : 0, hidden }
}

/**
 * This payment's refunds that wait at Stripe. On a mixed cart's intent only those that name the payment: one started in the dashboard names
 * nobody, and is not put on either order (`nameless`, only logged: whoever started it there sees it there).
 */
export const findPendingRefunds = (payment: RefundedPayment, stripe: StripeRefundView): { pending: PendingRefund[]; nameless: StripeRefundFacts[] } => {
  const waiting = stripe.refunds.filter((refund) => refund.pending && !refund.failed)
  return {
    pending: waiting
      .filter((refund) => !payment.shared || refund.payment === payment.id)
      .map((refund) => ({
        stripe_id: refund.id,
        refund_id: refund.record ?? payment.told?.[refund.id] ?? null,
        payment_id: payment.id,
        amount: refund.amount,
        shared: payment.shared,
        since: new Date(refund.createdAt).toISOString(),
        ...(refund.reason ? { reason: refund.reason } : {}),
      })),
    nameless: payment.shared ? waiting.filter((refund) => !refund.payment) : [],
  }
}

/** The order's list with this payment's part as Stripe has it now; the same array when nothing changed. */
export const withPendingRefunds = (listed: readonly PendingRefund[], paymentId: string, now: readonly PendingRefund[]): readonly PendingRefund[] => {
  const mine = listed.filter((row) => row.payment_id === paymentId)
  const key = (row: PendingRefund) => `${row.stripe_id} ${row.amount} ${row.reason ?? ""}`
  const same = mine.length === now.length && now.every((row) => mine.some((old) => key(old) === key(row)))
  return same ? listed : [...listed.filter((row) => row.payment_id !== paymentId), ...now]
}

const listOf = (mark: unknown): string[] => {
  const listed = (mark as { failed_refunds?: unknown } | null | undefined)?.failed_refunds
  return Array.isArray(listed) ? listed : []
}

/** The refunds at Stripe whose failure is on the mark and whose record is gone from the shop. */
export const writtenOffAtStripe = (mark: unknown, records: readonly { id: string }[]): string[] =>
  Object.entries((mark as { failed_at_stripe?: Record<string, string> } | null | undefined)?.failed_at_stripe ?? {})
    .filter(([refundId]) => !records.some((row) => row.id === refundId))
    .map(([, stripeId]) => stripeId)

/**
 * The failures that are SURELY missing at Stripe: one a person made good by bank transfer (Stripe never sees that money), and one that is on the
 * mark while its record still counts (a round cut in half). Of two equal failures with one sent again at Stripe, the wrong one would be named
 * without this, and the customer paid twice (barracuda 86298).
 */
export const lookedForFirst = (mark: unknown, notes: readonly FailedRefundNote[]): string[] => [
  ...notes.filter((note) => sentParts(note).length).map((note) => note.stripe_id),
  ...Object.values((mark as { failed_at_stripe?: Record<string, string> } | null | undefined)?.failed_at_stripe ?? {}),
]

/**
 * The pairs already written down, on a note or on the mark. The time between record and refund is a guess, and one that reached Stripe late could
 * be taken for its neighbour's; once a pair is written, the next rounds keep to it.
 */
export const toldPairs = (mark: unknown, notes: readonly FailedRefundNote[]): Record<string, string> => ({
  ...Object.fromEntries(notes.map((note) => [note.stripe_id, note.refund_id])),
  ...Object.fromEntries(
    Object.entries((mark as { failed_at_stripe?: Record<string, string> } | null | undefined)?.failed_at_stripe ?? {}).map(([refundId, stripeId]) => [stripeId, refundId])
  ),
})

/**
 * The hand-refund mark of a called-off order with a failed refund's amount on it; `null` when the refund is on it already. An amount still
 * open stays and this one is added; a part a person has settled is history (`hand-refund-mark.ts`), and only this refund is asked for.
 *
 * NEVER MORE THAN WHAT IS KEPT: captured, less the refunds that went through, less what a person sent back. If nothing is kept beyond that, the
 * refund is only listed, and nothing is asked for.
 *
 * WHAT A PERSON SENT OF THIS REFUND WHILE THE ORDER WAS LIVE (its note's settlement) goes onto the mark as settled: it is not asked for, and
 * the cancel guard sees it. Without it an order closed with an open parcel and canceled later would send the money to the card again.
 */
export const markWithFailedRefund = (order: FailedRefundOrder, refund: FailedRefund, now: Date): HandRefundMark | null => {
  const note = order.notes.find((row) => row.refund_id === refund.refundId)
  const sent = sentParts(note)
  const listed = listOf(order.mark)
  if (listed.includes(refund.refundId)) return null

  const old = withSettledParts(order.mark, sent)
  const failed = [...listed, refund.refundId]
  const names = { failed_refunds: failed, failed_at_stripe: { ...(old.failed_at_stripe as Record<string, string> | undefined), [refund.refundId]: refund.stripeId } }
  // the records of failed refunds count until they are written off: a round cut in half leaves one behind
  const wentBack = total(order.refunds.filter((row) => !failed.includes(row.id)))
  const owed = Math.max(0, refund.amount - total(sent))
  const amount = Math.min(openAmount(old) + owed, order.captured - wentBack - handSettledAmount(old))
  if (!(amount > NOTHING) || !(owed > NOTHING)) return { ...old, ...names }

  const { noted_before, ...mark } = reopenedMark(old, amount, now)
  // told before on this order while it was live, about any part of the amount that is open now
  const before = !!note || (openAmount(old) > 0 && noted_before === true)
  return { ...mark, ...names, ...(before ? { noted_before: true } : {}) }
}

export type FailedRefundOperations = {
  /** The card payments with a refund made since then, and those with a failure noted or a refund listed as waiting on their order. */
  refundedSince(since: Date): Promise<RefundedPayment[]>
  load(paymentId: string): Promise<RefundedPayment | null>
  atStripe(payment: RefundedPayment): Promise<StripeRefundView>
  underPaymentLock<T>(orderId: string, job: () => Promise<T>): Promise<T>
  loadOrder(orderId: string): Promise<FailedRefundOrder | null>
  /** Writes the given ones on the order, in one write. */
  writeOrder(orderId: string, data: { mark?: HandRefundMark; notes?: FailedRefundNote[]; pending?: readonly PendingRefund[] }): Promise<void>
  /** The shop's refund record stops counting; can be repeated after a half-done one. */
  writeOff(payment: RefundedPayment, refund: FailedRefund): Promise<void>
  logError(message: string): void
}

export type FailedRefundRow = { orderId: string; paymentId: string; amount: number }
export type FailedRefundReport = {
  /** Payments refunded in the period. */
  payments: number
  /** Payments Stripe did not answer about. */
  unseen: string[]
  /** Marked; in a read-only round: what would be. */
  marked: FailedRefundRow[]
  /** Newly noted on a live order; in a read-only round: what would be. */
  noted: FailedRefundRow[]
  /** Newly noted as covered up by money sent back by hand, the order live or called off. */
  covered: FailedRefundRow[]
  /** Newly listed as waiting at Stripe. */
  pending: FailedRefundRow[]
  /** Stripe has more money than the shop knows of, and no failed refund explains it. */
  unexplained: FailedRefundRow[]
  /** Found, but the shop could not write it; the next round tries again. */
  notWritten: FailedRefundRow[]
}

/** What a finding puts on its order, in writes the next round can finish. `write: false` tells the same without any of them. */
const putOnOrder = async (
  ops: FailedRefundOperations,
  payment: RefundedPayment,
  found: FailedRefundFinding,
  waiting: PendingRefund[],
  write: boolean,
  now: Date
) => {
  const done = {
    marked: [] as FailedRefund[],
    noted: [] as FailedRefund[],
    covered: [] as FailedRefund[],
    twice: [] as FailedRefundNote[],
    pending: [] as PendingRefund[],
  }
  const order = await ops.loadOrder(payment.orderId)
  if (!order) return done

  const listed = order.pending ?? []
  const pending = withPendingRefunds(listed, payment.id, waiting)
  done.pending = waiting.filter((refund) => !listed.some((row) => row.stripe_id === refund.stripe_id))
  /*
    WITH THE FIRST WRITE, whichever it is: a refund that failed since must not stand on the order as waiting ("do not send it by hand") and as
    failed ("send it by hand") at once, and a round cut in half would leave it so.
  */
  let listWritten = pending === listed
  const put = async (data: { mark?: HandRefundMark; notes?: FailedRefundNote[] }) => {
    if (!data.mark && !data.notes && listWritten) return
    await ops.writeOrder(payment.orderId, { ...data, ...(listWritten ? {} : { pending }) })
    listWritten = true
  }

  for (const refund of found.failed) {
    const others = order.notes.filter((note) => note.refund_id !== refund.refundId)
    if (order.calledOff) {
      const mark = markWithFailedRefund(order, refund, now)
      if (write) await put({ ...(mark ? { mark } : {}), ...(others.length < order.notes.length ? { notes: others } : {}) })
      if (write) await ops.writeOff(payment, refund)
      order.mark = mark ?? order.mark
      order.notes = others
      done.marked.push(refund)
    }
  }

  // the notes as they should stand; written once, and only if something changed
  const note = (refund: FailedRefund, covered: boolean) => {
    const old = order.notes.find((row) => row.refund_id === refund.refundId)
    if (!old) {
      done[covered ? "covered" : "noted"].push(refund)
      return { refund_id: refund.refundId, stripe_id: refund.stripeId, payment_id: payment.id, amount: refund.amount, shared: payment.shared, at: now.toISOString(), covered }
    }
    // surely missing, though a person sent it at Stripe: that one failed too
    const refuted = !covered && old.settled?.how === "at_stripe"
    if (old.covered === covered && !refuted) return old
    if (old.covered === undefined) return { ...old, covered }
    // it turned, or was refuted: what a person said does not hold any more, so the note speaks again
    done[covered ? "covered" : "noted"].push(refund)
    const { settled, even_at_stripe: _even, ...rest } = old
    return { ...rest, stripe_id: refund.stripeId, covered, ...(settled ? { settled_before: [...(old.settled_before ?? []), settled] } : {}) }
  }
  const standing: FailedRefundNote[] = [
    ...(order.calledOff ? [] : found.failed.map((refund) => note(refund, false))),
    ...found.hidden.map((refund) => note(refund, true)),
  ]
  const rest = order.notes.flatMap((row): FailedRefundNote[] => {
    if (standing.some((one) => one.refund_id === row.refund_id)) return []
    if (row.payment_id !== payment.id) return [row]
    // a difference nothing explains: "not known" is the true sentence, and the note stays
    if (found.unexplained > 0) return [row.covered === undefined ? { ...row, covered: true } : row]
    // put right at Stripe since: the note goes, unless a person settled it. Then the customer may have it twice, which is said once
    if (!row.settled) return []
    // sent at Stripe: that it is gone there is what was said
    if (row.even_at_stripe || row.settled.how === "at_stripe") return [row]
    done.twice.push(row)
    return [{ ...row, even_at_stripe: now.toISOString() }]
  })
  const notes = [...rest, ...standing]
  const same = notes.length === order.notes.length && notes.every((row) => order.notes.includes(row))
  if (write) await put(same ? {} : { notes })
  return done
}

export type SettleNoteInput = {
  refund_id: string
  stripe_id: string
  /** What the page showed: a note that turned since is another question. */
  covered: boolean
  how: NoteSettlement["how"]
  by: string
  reason: string
}
export type NoteRef = Pick<SettleNoteInput, "refund_id" | "stripe_id" | "covered">

const noteOf = (notes: readonly FailedRefundNote[], ref: NoteRef) =>
  notes.find((note) => note.refund_id === ref.refund_id && note.stripe_id === ref.stripe_id && note.covered === ref.covered)

/** The notes after a person settled one; `null`: it is not there as the page showed it; "already": the first settlement stays. */
export const settleNote = (notes: readonly FailedRefundNote[], input: SettleNoteInput, now: Date): FailedRefundNote[] | "already" | null => {
  const note = noteOf(notes, input)
  // sent once already, and it speaks again: that money may have arrived, whatever Stripe says of the refund
  const mayHaveIt = note?.covered || note?.settled_before?.some(({ how }) => how === "transferred" || how === "in_shop")
  if (!note || (input.how === "customer_has_it" && !mayHaveIt) || (input.how === "at_stripe" && note.shared)) return null
  if (note.settled) return "already"
  const settled: NoteSettlement = { how: input.how, amount: note.amount, at: now.toISOString(), by: input.by, reason: input.reason }
  return notes.map((row) => (row === note ? { ...row, settled } : row))
}

/** A settlement pressed by mistake, taken back; possible as long as there is a note (a call-off makes a mark of it). */
export const reopenNote = (notes: readonly FailedRefundNote[], ref: NoteRef): FailedRefundNote[] | "already" | null => {
  const note = noteOf(notes, ref)
  if (!note) return null
  if (!note.settled) return "already"
  const { settled: _settled, even_at_stripe: _even, ...open } = note
  return notes.map((row) => (row === note ? open : row))
}

export const checkFailedRefunds = async (
  ops: FailedRefundOperations,
  { write, now = new Date() }: { write: boolean; now?: Date }
): Promise<FailedRefundReport> => {
  const payments = await ops.refundedSince(new Date(now.getTime() - FAILED_REFUND_LOOK_BACK_DAYS * 24 * 60 * 60 * 1000))
  const report: FailedRefundReport = { payments: payments.length, unseen: [], marked: [], noted: [], covered: [], pending: [], unexplained: [], notWritten: [] }
  const look = async (payment: RefundedPayment) => {
    const view = await ops.atStripe(payment)
    return { found: findFailedRefunds(payment, view), ...findPendingRefunds(payment, view) }
  }
  const namelessTold = new Set<string>()

  let silent = 0
  for (const payment of payments) {
    if (silent >= SILENT_IN_A_ROW) {
      report.unseen.push(payment.id)
      continue
    }
    let found: FailedRefundFinding
    let pending: PendingRefund[]
    try {
      const seen = await look(payment)
      ;({ found, pending } = seen)
      for (const refund of seen.nameless) {
        // both orders of a mixed cart ask about the same intent
        if (namelessTold.has(refund.id)) continue
        namelessTold.add(refund.id)
        ops.logError(
          `Payment ${payment.intentId}: a refund of ${refund.amount} started at Stripe (${refund.id}) has not gone out yet, and it does not say which order of the mixed cart it belongs to`
        )
      }
      silent = 0
    } catch (error) {
      silent += 1
      report.unseen.push(payment.id)
      ops.logError(`Failed refunds: Stripe was not readable for payment ${payment.id} of order ${payment.orderId} (${errorText(error)})`)
      continue
    }

    const row = (amount: number) => ({ orderId: payment.orderId, paymentId: payment.id, amount })
    if (found.failed.length || found.hidden.length || payment.noted.length || pending.length || payment.waiting?.length) {
      try {
        // read again inside the lock, the payment and the order both: a refund, a call-off or a hand settlement may have run since
        const { marked, noted, covered, twice, pending: newlyPending } = write
          ? await ops.underPaymentLock(payment.orderId, async () => {
              const fresh = await ops.load(payment.id)
              if (!fresh) return { marked: [], noted: [], covered: [], twice: [], pending: [] }
              const seen = await look(fresh)
              return putOnOrder(ops, fresh, seen.found, seen.pending, true, now)
            })
          : await putOnOrder(ops, payment, found, pending, false, now)
        const names = (refunds: FailedRefund[]) => refunds.map((refund) => refund.stripeId).join(", ")
        if (marked.length) {
          report.marked.push(row(total(marked)))
          if (write)
            ops.logError(
              `Order ${payment.orderId}: ${total(marked)} was refunded, but the bank sent it back (${names(marked)}); the money is here, it needs a hand refund`
            )
        }
        if (noted.length) {
          report.noted.push(row(total(noted)))
          if (write)
            ops.logError(
              `Order ${payment.orderId}: ${total(noted)} was refunded, but the bank sent it back (${names(noted)}); the order is live, it is noted for the OS. Do not refund it again in the shop admin`
            )
        }
        if (covered.length) {
          report.covered.push(row(total(covered)))
          if (write)
            ops.logError(
              `Order ${payment.orderId}: the bank sent a refund back (${names(covered)}), and money sent back by hand covers it up; the shop cannot tell what that was for. It is noted for the OS: look in Stripe whether the customer has it`
            )
        }
        if (newlyPending.length) {
          report.pending.push(row(total(newlyPending)))
          if (write)
            ops.logError(
              `Order ${payment.orderId}: a refund of ${total(newlyPending)} has not gone out at Stripe yet (${newlyPending.map((refund) => refund.stripe_id).join(", ")}); its balance probably does not cover it. Top the balance up; do NOT send the money by hand, the customer would have it twice`
            )
        }
        if (write && twice.length)
          ops.logError(
            `Order ${payment.orderId}: a person settled a refund the bank had sent back (${twice.map((note) => note.stripe_id).join(", ")}), and Stripe shows the money gone back too; if it also went by bank transfer, the customer has it twice`
          )
      } catch (error) {
        report.notWritten.push(row(total(found.failed)))
        ops.logError(
          `Order ${payment.orderId}: what Stripe says of its refunds (failed: ${total(found.failed)}, waiting: ${total(pending)}) could not be written on it (${errorText(error)}); the next round tries again`
        )
      }
    }

    if (found.unexplained > 0) {
      report.unexplained.push(row(found.unexplained))
      ops.logError(
        `Order ${payment.orderId}: Stripe has ${found.unexplained} more of payment ${payment.intentId} than the shop knows of, and no failed refund explains it; look at it in Stripe`
      )
    }
  }
  return report
}

/** The round in one line; `null` when there is nothing to say. */
export const failedRefundSummary = (report: FailedRefundReport): string | null =>
  report.unseen.length || report.marked.length || report.noted.length || report.covered.length || report.pending.length || report.unexplained.length || report.notWritten.length
    ? `Failed refunds: ${report.payments} refunded card payments, NOT SEEN at Stripe ${report.unseen.length}, marked ${report.marked.length}, noted on a live order ${report.noted.length}, noted as covered up ${report.covered.length}, waiting at Stripe ${report.pending.length}, unexplained difference ${report.unexplained.length}, could not be written ${report.notWritten.length}`
    : null
