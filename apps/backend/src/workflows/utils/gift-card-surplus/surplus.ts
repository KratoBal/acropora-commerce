import { amountOf, giftCardCredits, type CreditLineRow } from "../gift-card-credit"
import { LOYALTY_CREDIT_REFERENCE, loyaltyCredits, pointsOfCredit } from "../loyalty/loyalty-credit"
import { errorText } from "../error-text"

/**
 * THE SURPLUS OF A GIFT CARD GOES BACK TO THE CARD (card d305e78a). When an order gets cheaper than what the card paid on it
 * (an item removed, a cheaper shipping method, a split), Medusa keeps the order's `gift_card` credit line as it was and the
 * total goes below zero: the customer's money stays spent on the card. Measured on the test shop's #333: 11 500 Ft order,
 * 12 000 Ft off the card, total -500.
 *
 * TWO STEPS, IN THIS ORDER (acrobot): first a NEGATIVE `gift_card` credit line on the order (the order's total is then 0, and
 * the order says what happened), then the card's ledger gets the money back, once per negative line. So money never moves
 * without the order saying so, and a run that stopped between the two is finished by the next one.
 *
 * THE REFUND'S KEY IS NOT THE LINE'S ID (barracuda on #1252): every new order version (an edit, a fulfillment, a shipment, a
 * delivery, a return) copies the credit lines under new ids, so a key with the id gave the same surplus again each time. The key
 * is the card and the version that made the line (`metadata.created_in_version`, which Medusa carries on to the copies). Nothing is charged to the card again when an order gets dearer afterwards: the difference is paid with the
 * order's own payment method.
 *
 * THE CUSTOMER IS TOLD ONCE PER WRITE-BACK (card 8580f7f4): only the run that put the money on the card asks for the mail, after
 * the order's lock is let go. A mail that fails is logged and is no failure of the write-back.
 *
 * A cancelled or unsuccessfully closed order is left alone: its cancellation gives the whole share back
 * (`giveBackGiftCardShare`, which takes what the ledger still holds).
 *
 * THE SAME FOR LOYALTY POINTS (card b5677bad): a negative `loyalty_points` line, then the customer's ledger, in WHOLE points at what a
 * point was worth in this order (its own line's amount over its points, not today's setting). No mail about them. A card and points are
 * never on one order. The names below say "card" for both payers.
 */
export type SurplusOrder = {
  id: string
  status?: string | null
  total?: unknown
  metadata?: Record<string, unknown> | null
  credit_lines?: (CreditLineRow | null)[] | null
  display_id?: number | null
  email?: string | null
}

/** Money this run put back on a card, with the ledger key it went under. */
export type SurplusWriteBack = { card: string; amount: number; key: string }

export type PointsBack = { customer_id: string; cart_id: string; order_id: string; points: number; version: number }

export type SurplusOperations = {
  load: (orderId: string) => Promise<SurplusOrder | null>
  businessStatus: (orderId: string) => Promise<string | null>
  addCreditLines: (orderId: string, lines: { reference: string; reference_id: string; amount: number }[]) => Promise<void>
  refundCard: (input: {
    gift_card_id: string
    amount: number
    reference: string
    key: string
  }) => Promise<{ repeated: boolean }>
  refundPoints: (input: PointsBack) => Promise<{ repeated: boolean }>
  /** Writes this one key of the order's metadata and no other: the order module merges it in. */
  setFailures: (orderId: string, failures: number) => Promise<void>
  /** One run per order at a time: two runs side by side would both see the surplus and write it back twice. */
  lock: <T>(orderId: string, job: () => Promise<T>) => Promise<T>
  /** The mail about one write-back; it may throw. */
  notify: (order: SurplusOrder, back: SurplusWriteBack) => Promise<void>
  log: { info: (message: string) => void; error: (message: string) => void }
}

/** After this many failed runs the sweep leaves the order and the log says a person has to look (acrobot). */
export const SURPLUS_MAX_FAILURES = 3
export const SURPLUS_FAILURES_KEY = "gift_card_surplus_failures"

export const surplusFailuresOf = (order: Pick<SurplusOrder, "metadata">): number =>
  Number(order.metadata?.[SURPLUS_FAILURES_KEY] ?? 0) || 0

/** The lines something can go back from: the gift card's and the points'. */
const creditsOf = (order: SurplusOrder) => [...giftCardCredits(order.credit_lines), ...loyaltyCredits(order.credit_lines)]

/** What one point paid in this order. No line that says it: no point moves (a guess would make or lose the customer's points). */
const pointWorthOf = (order: SurplusOrder, customerId: string): number => {
  const line = loyaltyCredits(order.credit_lines).find((one) => one.reference_id === customerId && pointsOfCredit(one) > 0)
  const worth = line ? amountOf(line.amount) / pointsOfCredit(line) : 0
  if (!(worth > 0)) throw new Error(`the order's credit lines do not say what the points of customer ${customerId} were worth`)
  return worth
}

/** What each card gets back now: the order's negative total, out of what the cards still pay on it. Whole forints, whole points. */
export function surplusLinesOf(order: SurplusOrder): { reference: string; reference_id: string; amount: number }[] {
  if (order.total === null || order.total === undefined) return []
  const total = amountOf(order.total)
  if (!(Math.round(total) < 0)) return []
  // never more than the order owes: a fraction stays, it is not rounded up (the dust of the float aside)
  let surplus = Math.floor(-total + 1e-6)

  const paid = new Map<string, { reference: string; reference_id: string; still: number }>()
  for (const line of creditsOf(order)) {
    if (!line.reference || !line.reference_id) continue
    const key = `${line.reference}:${line.reference_id}`
    const { still = 0 } = paid.get(key) ?? {}
    paid.set(key, { reference: line.reference, reference_id: line.reference_id, still: still + amountOf(line.amount) })
  }
  const lines: { reference: string; reference_id: string; amount: number }[] = []
  for (const { still, ...payer } of paid.values()) {
    let back = Math.min(surplus, Math.floor(still))
    if (back >= 1 && payer.reference === LOYALTY_CREDIT_REFERENCE) {
      const worth = pointWorthOf(order, payer.reference_id)
      back = Math.floor(back / worth + 1e-6) * worth
    }
    if (back < 1) continue
    lines.push({ ...payer, amount: -back })
    surplus -= back
  }
  return lines
}

/** The negative lines on the order, each with the cart its card was redeemed for (the ledger's reference). */
export function writtenBackLinesOf(order: SurplusOrder): { version: number; card: string; cartId: string; amount: number }[] {
  const lines = giftCardCredits(order.credit_lines)
  return lines
    .filter((line) => amountOf(line.amount) < 0 && !!line.reference_id)
    .map((line) => {
      const cartId = lines.find((other) => other.reference_id === line.reference_id && typeof other.metadata?.cart_id === "string")
        ?.metadata?.cart_id
      if (typeof cartId !== "string")
        throw new Error(`the order's credit lines do not name the cart card ${line.reference_id} was redeemed for`)
      const version = Number(line.metadata?.created_in_version)
      // no fallback key: a key that does not survive the copies would pay the card again
      if (!Number.isInteger(version) || version < 1)
        throw new Error(`the written-back line of card ${line.reference_id} does not name the order version that made it`)
      return { version, card: line.reference_id!, cartId, amount: Math.round(-amountOf(line.amount)) }
    })
}

/** The same of the points: the points each negative line gave back, by the customer and the cart they were redeemed for. */
export function writtenBackPointsOf(order: SurplusOrder): PointsBack[] {
  const lines = loyaltyCredits(order.credit_lines)
  return lines
    .filter((line) => amountOf(line.amount) < 0 && !!line.reference_id)
    .map((line) => {
      const customer = line.reference_id!
      const cartId = lines.find((other) => other.reference_id === customer && typeof other.metadata?.cart_id === "string")?.metadata?.cart_id
      if (typeof cartId !== "string") throw new Error(`the order's credit lines do not name the cart of customer ${customer}'s points`)
      const version = Number(line.metadata?.created_in_version)
      // no fallback key, as above
      if (!Number.isInteger(version) || version < 1)
        throw new Error(`the written-back points of customer ${customer} do not name the order version that made them`)
      return {
        customer_id: customer,
        cart_id: cartId,
        order_id: order.id,
        points: Math.round(-amountOf(line.amount) / pointWorthOf(order, customer)),
        version,
      }
    })
}

/** The orders the sweep looks at: a card's credit, and either a surplus or a write-back whose ledger half may be missing. */
export const needsSurplusRun = (order: SurplusOrder): boolean => {
  const lines = creditsOf(order)
  if (!lines.length) return false
  return Math.round(amountOf(order.total)) < 0 || lines.some((line) => amountOf(line.amount) < 0)
}

export type SurplusOutcome = "nothing" | "done" | "cancelled" | "failed"

/** NEVER THROWS: a failure is counted on the order and logged; the next run (the event or the sweep) takes it up again. */
export async function returnGiftCardSurplus(orderId: string, ops: SurplusOperations): Promise<SurplusOutcome> {
  let order: SurplusOrder | null = null
  const sent: SurplusWriteBack[] = []
  const outcome = await writeBack()
  for (const back of sent) {
    try {
      await ops.notify(order!, back)
    } catch (error) {
      ops.log.error(
        `Order ${orderId}: ${back.amount} is back on gift card ${back.card}, but the mail about it was not sent (${errorText(error)}).`
      )
    }
  }
  return outcome

  async function writeBack(): Promise<SurplusOutcome> {
    try {
      return await ops.lock(orderId, async () => {
        order = await ops.load(orderId)
        if (!order || !needsSurplusRun(order)) return "nothing"
        if (order.status === "canceled" || (await ops.businessStatus(orderId)) === "closed_unsuccessfully") return "cancelled"

        const missing = surplusLinesOf(order)
        if (missing.length) {
          await ops.addCreditLines(orderId, missing)
          order = (await ops.load(orderId)) ?? order
        }
        for (const back of writtenBackLinesOf(order)) {
          const key = `surplus:${orderId}:${back.card}:v${back.version}`
          const { repeated } = await ops.refundCard({ gift_card_id: back.card, amount: back.amount, reference: back.cartId, key })
          if (!repeated) {
            sent.push({ card: back.card, amount: back.amount, key })
            ops.log.info(`Order ${orderId}: ${back.amount} of the surplus is back on gift card ${back.card}.`)
          }
        }
        for (const back of writtenBackPointsOf(order)) {
          const { repeated } = await ops.refundPoints(back)
          if (!repeated) ops.log.info(`Order ${orderId}: ${back.points} points of the surplus are back at customer ${back.customer_id}.`)
        }
        if (surplusFailuresOf(order)) await ops.setFailures(orderId, 0)
        return "done"
      })
    } catch (error) {
      const failed = order as SurplusOrder | null
      const failures = (failed ? surplusFailuresOf(failed) : 0) + 1
      const reason = errorText(error)
      ops.log.error(
        failures >= SURPLUS_MAX_FAILURES
          ? `Order ${orderId}: the surplus of its gift card or points could not be written back ${failures} times (${reason}). The sweep does NOT try again: put it back by hand.`
          : `Order ${orderId}: the surplus of its gift card or points could not be written back (${reason}); it is tried again.`
      )
      if (failed) await ops.setFailures(orderId, failures).catch(() => undefined)
      return "failed"
    }
  }
}
