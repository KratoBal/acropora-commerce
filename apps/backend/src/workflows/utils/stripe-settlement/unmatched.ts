import { STRIPE_PROVIDER_ID } from "../stripe-config"
import { majorUnit } from "./feed"
import { intentOfPayment, ordersByIntent } from "./orders"
import type { StripeReader } from "./reader"

/**
 * CARD MONEY HELD OR TAKEN WITH NO ORDER BEHIND IT (acrobot 78759, the first-24-hours check). The customer's card went through, but
 * the cart never became an order: neither the webshop's nor the OS's order list shows it, only Stripe does.
 *
 * IT STARTS FROM THE SHOP'S OWN PAYMENT SESSIONS, NOT FROM STRIPE'S LIST. Every PaymentIntent of a checkout is on a session's `data`
 * (the provider writes it there when the card step opens), so the intents are known without listing Stripe, and the reader's
 * condition stands as it is: `payment_intents/<id>` is retrieved, the list (which carries customers' data) stays refused. A payment taken in Stripe outside
 * the shop has no session, so it is not reported here.
 *
 * WHAT COUNTS: an intent that no order carries and whose status at Stripe is `requires_capture` (held) or `succeeded` (taken). An
 * abandoned checkout stays at `requires_payment_method` or is `canceled`: no money, not reported.
 *
 * IT NEVER ANSWERS A FALSE ZERO: an intent Stripe did not answer for is counted in `unread`, and `truncated` says that a cap was
 * reached. The caller may read an empty `unmatched` as "none" only when `unread` is 0 and `truncated` is false.
 *
 * NOT COVERED, stated: a session deleted from the cart (its row is gone, so its intent is unknown here). Medusa cancels the intent first,
 * which releases held money, but it also accepts an intent that has already succeeded, so a payment taken before the session was deleted
 * is not seen. And an order more than `ORDER_LOOKBACK_DAYS` older than the window, paid now through a payment link, would be reported
 * although it has an order.
 */
export const MONEY_STATUSES = ["requires_capture", "succeeded"] as const

/** At most this many sessions are read per request, the newest first. */
export const SESSION_CAP = 1000
/** At most this many intents are asked from Stripe per request (one GET each). */
export const INTENT_CAP = 200
/** This many of them at a time. */
const PARALLEL = 5

export type UnmatchedPayment = {
  payment_intent: string
  status: string
  /** When the card step opened (the session's creation), not when the card was charged. */
  session_created_at: string
  currency: string
  amount_minor: number
  amount: number
}

export type UnmatchedPayments = {
  hours: number
  grace_minutes: number
  /** Stripe intents of the window's sessions, and how many of them no order carries (each of those was asked from Stripe). */
  intents: number
  without_order: number
  unmatched: UnmatchedPayment[]
  unread: number
  truncated: boolean
}

type Session = { provider_id?: unknown; data?: unknown; created_at: string | Date }
export type SessionLister = {
  listPaymentSessions(filters: Record<string, unknown>, config: Record<string, unknown>): Promise<unknown[]>
}

export const unmatchedPayments = async (
  deps: { read: StripeReader; payments: SessionLister; query: Parameters<typeof ordersByIntent>[0] },
  input: { hours: number; graceMinutes: number; now?: number },
): Promise<UnmatchedPayments> => {
  const now = input.now ?? Date.now()
  const since = new Date(now - input.hours * 60 * 60 * 1000)
  // a checkout that is just being finished has its card held before its order exists: it gets this long
  const until = new Date(now - input.graceMinutes * 60 * 1000)
  const sessions = (await deps.payments.listPaymentSessions(
    { provider_id: STRIPE_PROVIDER_ID, created_at: { $gte: since.toISOString(), $lte: until.toISOString() } },
    { select: ["id", "provider_id", "data", "created_at"], take: SESSION_CAP, order: { created_at: "DESC" } },
  )) as Session[]

  // one intent can stand on several sessions (a mixed cart's shared payment); its earliest session dates it
  const opened = new Map<string, string>()
  for (const session of sessions) {
    const intent = intentOfPayment(session)
    if (intent) opened.set(intent, new Date(session.created_at).toISOString())
  }
  // no upper end for the orders: here the order comes AFTER the session, by as long as the checkout took
  const matched = await ordersByIntent(deps.query, new Set(opened.keys()), Math.floor(since.getTime() / 1000))
  const open = [...opened.keys()].filter((intent) => !matched.orders.has(intent))
  const asked = open.slice(0, INTENT_CAP)

  const unmatched: UnmatchedPayment[] = []
  let unread = 0
  for (let at = 0; at < asked.length; at += PARALLEL) {
    await Promise.all(
      asked.slice(at, at + PARALLEL).map(async (intent) => {
        const answer = await deps.read(`payment_intents/${intent}`).catch(() => null)
        const status = answer?.status === 200 ? answer.body?.status : undefined
        if (typeof status !== "string") {
          unread += 1
          return
        }
        if (!(MONEY_STATUSES as readonly string[]).includes(status)) return
        const currency = String(answer?.body?.currency ?? "").toLowerCase()
        // a taken payment says what was taken, a held one what is held
        const minor = Number(status === "succeeded" ? answer?.body?.amount_received : answer?.body?.amount_capturable)
        unmatched.push({
          payment_intent: intent,
          status,
          session_created_at: opened.get(intent) as string,
          currency,
          amount_minor: minor,
          amount: majorUnit(minor, currency),
        })
      }),
    )
  }
  unmatched.sort((a, b) => b.session_created_at.localeCompare(a.session_created_at))
  return {
    hours: input.hours,
    grace_minutes: input.graceMinutes,
    intents: opened.size,
    without_order: open.length,
    unmatched,
    unread,
    truncated: sessions.length >= SESSION_CAP || open.length > asked.length || matched.truncated,
  }
}
