import { handSettledAmount, openAmount, reopenedMark, type HandRefundMark } from "./hand-refund-mark"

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
 *   - more money, and no such refund: an error line for a person, nothing is written (acrobot 85488: the difference can have another cause);
 *   - Stripe silent: nothing is written about that payment, and the summary says how many were not seen.
 *
 * NO MONEY MOVES AND NO MAIL GOES. THE MARK IS WRITTEN BEFORE THE RECORD: until the record is written off the difference is still there, so a
 * round cut in half is finished by the next one, and the refund's id on the mark keeps its amount from being added twice.
 */

/** On a live order's metadata: the failed card refunds nobody has put right yet. */
export const FAILED_REFUND_NOTES_KEY = "card_refunds_sent_back"

/**
 * How far back a refund is asked about. Stripe: a bank that cannot take a refund sends it back within "up to 30 days"
 * (docs.stripe.com/refunds, read 2026-12-29); five more for a refund that waited before it went, and for days the check did not run.
 * WHAT IS LOST BEYOND IT: a refund failing later than this is not noticed here, the order goes on reading as refunded; Stripe's own e-mail to
 * the account and its balance are then the only sign. A failure NOTED on a live order is looked at for as long as the note is there.
 */
export const FAILED_REFUND_LOOK_BACK_DAYS = 35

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
  /** What a person sent back by hand on its order; the shop's records do not have it, Stripe may (a refund started in its dashboard). */
  handSettled: number
}

export type FailedRefundNote = {
  refund_id: string
  stripe_id: string
  payment_id: string
  amount: number
  /** On a mixed cart's intent a refund started at Stripe cannot be told apart from the other order's: the money goes back by bank transfer. */
  shared: boolean
  at: string
}

/** The order as it stands, read inside its payment lock. */
export type FailedRefundOrder = {
  calledOff: boolean
  /** Of all its payments. */
  captured: number
  refunds: { id: string; amount: number }[]
  mark: unknown
  notes: FailedRefundNote[]
}

export type StripeRefundFacts = {
  id: string
  amount: number
  /** `failed` or `canceled` at Stripe: this money did not go. */
  failed: boolean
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
   * then this failure is not made good; or by bank transfer, and then it is). Never marked, only said.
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
  for (const refund of stripe.refunds.filter((candidate) => candidate.failed)) {
    if (!(more > NOTHING) || refund.amount - more > NOTHING) continue
    // a mixed cart's refund names the shop's record; a plain one is known by its amount, the nearest in time if there are several
    const [record] = records
      .filter((row) => (refund.record ? row.id === refund.record : Math.abs(row.amount - refund.amount) < NOTHING))
      .sort((a, b) => Math.abs(a.createdAt - refund.createdAt) - Math.abs(b.createdAt - refund.createdAt))
    if (!record) continue
    records.splice(records.indexOf(record), 1)
    failed.push({ refundId: record.id, stripeId: refund.id, amount: record.amount })
    more -= record.amount
  }
  const hidden = !(payment.shared ? nameless > NOTHING : payment.handSettled > NOTHING)
    ? []
    : stripe.refunds.flatMap((refund): FailedRefund[] => {
        const record =
          refund.failed &&
          records.find((row) => (payment.shared ? refund.payment === payment.id && row.id === refund.record : Math.abs(row.amount - refund.amount) < NOTHING))
        return record ? [{ refundId: record.id, stripeId: refund.id, amount: record.amount }] : []
      })
  return { failed, unexplained: more > NOTHING ? Math.round(more * 100) / 100 : 0, hidden }
}

/**
 * The hand-refund mark of a called-off order with a failed refund's amount on it; `null` when the refund is on it already. An amount still
 * open stays and this one is added; a part a person has settled is history (`hand-refund-mark.ts`), and only this refund is asked for.
 *
 * NEVER MORE THAN WHAT IS KEPT: captured, less the refunds that went through, less what a person sent back. If nothing is kept beyond that, the
 * refund is only listed, and nothing is asked for.
 */
export const markWithFailedRefund = (order: FailedRefundOrder, refund: FailedRefund, now: Date): HandRefundMark | null => {
  const old = (order.mark && typeof order.mark === "object" && !Array.isArray(order.mark) ? order.mark : {}) as HandRefundMark
  const listed = Array.isArray(old.failed_refunds) ? (old.failed_refunds as string[]) : []
  if (listed.includes(refund.refundId)) return null

  const failed = [...listed, refund.refundId]
  // the records of failed refunds count until they are written off: a round cut in half leaves one behind
  const wentBack = total(order.refunds.filter((row) => !failed.includes(row.id)))
  const amount = Math.min(openAmount(old) + refund.amount, order.captured - wentBack - handSettledAmount(old))
  if (!(amount > NOTHING)) return { ...old, failed_refunds: failed }

  const { noted_before, ...mark } = reopenedMark(old, amount, now)
  // told before on this order while it was live, about any part of the amount that is open now
  const before = order.notes.some((note) => note.refund_id === refund.refundId) || (openAmount(old) > 0 && noted_before === true)
  return { ...mark, failed_refunds: failed, ...(before ? { noted_before: true } : {}) }
}

export type FailedRefundOperations = {
  /** The card payments with a refund made since then, and those with a failure noted on their order. */
  refundedSince(since: Date): Promise<RefundedPayment[]>
  load(paymentId: string): Promise<RefundedPayment | null>
  atStripe(payment: RefundedPayment): Promise<StripeRefundView>
  underPaymentLock<T>(orderId: string, job: () => Promise<T>): Promise<T>
  loadOrder(orderId: string): Promise<FailedRefundOrder | null>
  /** Writes the given ones on the order, in one write. */
  writeOrder(orderId: string, data: { mark?: HandRefundMark; notes?: FailedRefundNote[] }): Promise<void>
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
  /** Stripe has more money than the shop knows of, and no failed refund explains it. */
  unexplained: FailedRefundRow[]
  /** Found, but the shop could not write it; the next round tries again. */
  notWritten: FailedRefundRow[]
}

const text = (error: unknown) => String((error as { message?: unknown } | null | undefined)?.message ?? error)

/** What a finding puts on its order, in writes the next round can finish. `write: false` tells the same without any of them. */
const putOnOrder = async (ops: FailedRefundOperations, payment: RefundedPayment, found: FailedRefundFinding, write: boolean, now: Date) => {
  const done = { marked: [] as FailedRefund[], noted: [] as FailedRefund[] }
  const order = await ops.loadOrder(payment.orderId)
  if (!order) return done

  for (const refund of found.failed) {
    const others = order.notes.filter((note) => note.refund_id !== refund.refundId)
    if (order.calledOff) {
      const mark = markWithFailedRefund(order, refund, now)
      if (write && (mark || others.length < order.notes.length))
        await ops.writeOrder(payment.orderId, { ...(mark ? { mark } : {}), ...(others.length < order.notes.length ? { notes: others } : {}) })
      if (write) await ops.writeOff(payment, refund)
      order.mark = mark ?? order.mark
      order.notes = others
      done.marked.push(refund)
    } else if (others.length === order.notes.length) {
      order.notes = [
        ...others,
        { refund_id: refund.refundId, stripe_id: refund.stripeId, payment_id: payment.id, amount: refund.amount, shared: payment.shared, at: now.toISOString() },
      ]
      if (write) await ops.writeOrder(payment.orderId, { notes: order.notes })
      done.noted.push(refund)
    }
  }

  // put right at Stripe since: the note goes. A difference that is still there, or that cannot be told, keeps it
  if (write && !(found.unexplained > 0)) {
    const stands = [...found.failed, ...found.hidden].map((refund) => refund.refundId)
    const notes = order.notes.filter((note) => note.payment_id !== payment.id || stands.includes(note.refund_id))
    if (notes.length < order.notes.length) await ops.writeOrder(payment.orderId, { notes })
  }
  return done
}

export const checkFailedRefunds = async (
  ops: FailedRefundOperations,
  { write, now = new Date() }: { write: boolean; now?: Date }
): Promise<FailedRefundReport> => {
  const payments = await ops.refundedSince(new Date(now.getTime() - FAILED_REFUND_LOOK_BACK_DAYS * 24 * 60 * 60 * 1000))
  const report: FailedRefundReport = { payments: payments.length, unseen: [], marked: [], noted: [], unexplained: [], notWritten: [] }

  let silent = 0
  for (const payment of payments) {
    if (silent >= SILENT_IN_A_ROW) {
      report.unseen.push(payment.id)
      continue
    }
    let found: FailedRefundFinding
    try {
      found = findFailedRefunds(payment, await ops.atStripe(payment))
      silent = 0
    } catch (error) {
      silent += 1
      report.unseen.push(payment.id)
      ops.logError(`Failed refunds: Stripe was not readable for payment ${payment.id} of order ${payment.orderId} (${text(error)})`)
      continue
    }

    const row = (amount: number) => ({ orderId: payment.orderId, paymentId: payment.id, amount })
    if (found.failed.length || payment.noted.length) {
      try {
        // read again inside the lock, the payment and the order both: a refund, a call-off or a hand settlement may have run since
        const { marked, noted } = write
          ? await ops.underPaymentLock(payment.orderId, async () => {
              const fresh = await ops.load(payment.id)
              if (!fresh) return { marked: [], noted: [] }
              return putOnOrder(ops, fresh, findFailedRefunds(fresh, await ops.atStripe(fresh)), true, now)
            })
          : await putOnOrder(ops, payment, found, false, now)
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
      } catch (error) {
        report.notWritten.push(row(total(found.failed)))
        ops.logError(`Order ${payment.orderId}: a failed refund of ${total(found.failed)} could not be written on it (${text(error)}); the next round tries again`)
      }
    }

    if (found.unexplained > 0) {
      report.unexplained.push(row(found.unexplained))
      ops.logError(
        `Order ${payment.orderId}: Stripe has ${found.unexplained} more of payment ${payment.intentId} than the shop knows of, and no failed refund explains it; look at it in Stripe`
      )
    }
    if (found.hidden.length)
      ops.logError(
        `Order ${payment.orderId}: the bank sent a refund back (${found.hidden.map((refund) => refund.stripeId).join(", ")}), and money sent back by hand covers it up; the shop cannot tell what that was for. Look in Stripe whether the customer has it: this line comes every day while the refund is watched, also when all of it has gone back`
      )
  }
  return report
}

/** The round in one line; `null` when there is nothing to say. */
export const failedRefundSummary = (report: FailedRefundReport): string | null =>
  report.unseen.length || report.marked.length || report.noted.length || report.unexplained.length || report.notWritten.length
    ? `Failed refunds: ${report.payments} refunded card payments, NOT SEEN at Stripe ${report.unseen.length}, marked ${report.marked.length}, noted on a live order ${report.noted.length}, unexplained difference ${report.unexplained.length}, could not be written ${report.notWritten.length}`
    : null
