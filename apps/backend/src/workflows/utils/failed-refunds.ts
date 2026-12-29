/**
 * A CARD REFUND THAT FAILS LATER (card 909d3764). Stripe says "succeeded" at once, and the bank may send the money back afterwards.
 * MEASURED IN STRIPE TEST MODE 2026-12-29: order #1051's refund (33 490 Ft) turned `failed` (`expired_or_canceled_card`) within two hours,
 * the money was with us again, and the shop went on showing the order as refunded. Nothing listens for it: Medusa's Stripe provider
 * understands `payment_intent.*` events only.
 *
 * ONCE A DAY the shop asks Stripe about every card payment it refunded lately. THE MONEY DECIDES, not the word "failed": only when Stripe has
 * MORE of the payment than the shop thinks is anything wrong. A failed refund somebody has already made good at Stripe leaves nothing here.
 *
 *   - more money, and a failed or canceled refund AT STRIPE that is one of the shop's own: the order gets the hand-refund mark the OS already
 *     shows ("Kézi visszatérítés kell"), and the shop's refund record stops counting;
 *   - more money, and no such refund: an error line for a person, nothing is written (acrobot 85488: the difference can have another cause);
 *   - Stripe silent: nothing is written about that payment, and the summary says how many were not seen.
 *
 * NO MONEY MOVES AND NO MAIL GOES. THE MARK IS WRITTEN BEFORE THE RECORD: until the record is written off the difference is still there, so a
 * round cut in half is finished by the next one, and the refund's id on the mark keeps its amount from being added twice.
 */

/**
 * How far back a refund is asked about. Stripe: a bank that cannot take a refund sends it back within "up to 30 days"
 * (docs.stripe.com/refunds, read 2026-12-29); five more for a refund that waited before it went, and for days the check did not run.
 * WHAT IS LOST BEYOND IT: a refund failing later than this is not noticed here, the order goes on reading as refunded; Stripe's own e-mail to
 * the account and its balance are then the only sign.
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
export type FailedRefundFinding = { failed: FailedRefund[]; unexplained: number }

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
  return { failed, unexplained: more > NOTHING ? Math.round(more * 100) / 100 : 0 }
}

/**
 * The hand-refund mark with a failed refund's amount on it; `null` when it is on it already. An amount still open stays and this one is added;
 * a part a person has settled is history (`settled_before`), and only this refund is asked for.
 */
export const markWithFailedRefund = (mark: unknown, refund: FailedRefund, now: Date): Record<string, unknown> | null => {
  const old = (mark && typeof mark === "object" && !Array.isArray(mark) ? mark : {}) as Record<string, any>
  const listed: unknown[] = Array.isArray(old.failed_refunds) ? old.failed_refunds : []
  if (listed.includes(refund.refundId)) return null
  const { settled_at, settled_by, settled_note, ...rest } = old
  const amount = Number(old.captured_unrefunded) > 0 ? Number(old.captured_unrefunded) : 0
  return {
    credit_lines: 0,
    ...rest,
    captured_unrefunded: (settled_at ? 0 : amount) + refund.amount,
    at: now.toISOString(),
    failed_refunds: [...listed, refund.refundId],
    ...(settled_at
      ? {
          settled_before: [
            ...(Array.isArray(old.settled_before) ? old.settled_before : []),
            { amount, settled_at, settled_by, ...(settled_note ? { settled_note } : {}) },
          ],
        }
      : {}),
  }
}

export type FailedRefundOperations = {
  /** The card payments with a refund made since then. */
  refundedSince(since: Date): Promise<RefundedPayment[]>
  load(paymentId: string): Promise<RefundedPayment | null>
  atStripe(payment: RefundedPayment): Promise<StripeRefundView>
  underPaymentLock<T>(orderId: string, job: () => Promise<T>): Promise<T>
  /** Writes the hand-refund mark on the order (nothing, when this refund is on it). */
  markOrder(orderId: string, refund: FailedRefund): Promise<void>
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
  /** Stripe has more money than the shop knows of, and no failed refund explains it. */
  unexplained: FailedRefundRow[]
  /** Found, but the shop could not write it; the next round tries again. */
  notWritten: FailedRefundRow[]
}

const text = (error: unknown) => String((error as { message?: unknown } | null | undefined)?.message ?? error)

export const checkFailedRefunds = async (
  ops: FailedRefundOperations,
  { write, now = new Date() }: { write: boolean; now?: Date }
): Promise<FailedRefundReport> => {
  const payments = await ops.refundedSince(new Date(now.getTime() - FAILED_REFUND_LOOK_BACK_DAYS * 24 * 60 * 60 * 1000))
  const report: FailedRefundReport = { payments: payments.length, unseen: [], marked: [], unexplained: [], notWritten: [] }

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
    if (found.failed.length && write) {
      try {
        // read again inside the lock: a refund or a call-off may have run since
        const written = await ops.underPaymentLock(payment.orderId, async () => {
          const fresh = await ops.load(payment.id)
          if (!fresh) return []
          const again = findFailedRefunds(fresh, await ops.atStripe(fresh)).failed
          for (const refund of again) {
            await ops.markOrder(fresh.orderId, refund)
            await ops.writeOff(fresh, refund)
          }
          return again
        })
        if (written.length) {
          report.marked.push(row(total(written)))
          ops.logError(
            `Order ${payment.orderId}: ${total(written)} was refunded, but the bank sent it back (${written.map((refund) => refund.stripeId).join(", ")}); the money is here, it needs a hand refund`
          )
        }
      } catch (error) {
        report.notWritten.push(row(total(found.failed)))
        ops.logError(`Order ${payment.orderId}: a failed refund of ${total(found.failed)} could not be written on it (${text(error)}); the next round tries again`)
      }
    } else if (found.failed.length) report.marked.push(row(total(found.failed)))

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
  report.unseen.length || report.marked.length || report.unexplained.length || report.notWritten.length
    ? `Failed refunds: ${report.payments} refunded card payments, NOT SEEN at Stripe ${report.unseen.length}, marked ${report.marked.length}, unexplained difference ${report.unexplained.length}, could not be written ${report.notWritten.length}`
    : null
