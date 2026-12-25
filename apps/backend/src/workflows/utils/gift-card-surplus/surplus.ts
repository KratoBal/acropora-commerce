import { amountOf, giftCardCredits, GIFT_CARD_CREDIT_REFERENCE, type CreditLineRow } from "../gift-card-credit"

/**
 * THE SURPLUS OF A GIFT CARD GOES BACK TO THE CARD (card d305e78a). When an order gets cheaper than what the card paid on it
 * (an item removed, a cheaper shipping method, a split), Medusa keeps the order's `gift_card` credit line as it was and the
 * total goes below zero: the customer's money stays spent on the card. Measured on the test shop's #333: 11 500 Ft order,
 * 12 000 Ft off the card, total -500.
 *
 * TWO STEPS, IN THIS ORDER (acrobot): first a NEGATIVE `gift_card` credit line on the order (the order's total is then 0, and
 * the order says what happened), then the card's ledger gets the money back, once per negative line (the line's id is in the
 * refund's key). So money never moves without the order saying so, and a run that stopped between the two is finished by the
 * next one. Nothing is charged to the card again when an order gets dearer afterwards: the difference is paid with the
 * order's own payment method.
 *
 * A cancelled or unsuccessfully closed order is left alone: its cancellation gives the whole share back
 * (`giveBackGiftCardShare`, which takes what the ledger still holds).
 */
export type SurplusOrder = {
  id: string
  status?: string | null
  total?: unknown
  metadata?: Record<string, unknown> | null
  credit_lines?: (CreditLineRow | null)[] | null
}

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
  setFailures: (order: SurplusOrder, failures: number) => Promise<void>
  /** One run per order at a time: two runs side by side would both see the surplus and write it back twice. */
  lock: <T>(orderId: string, job: () => Promise<T>) => Promise<T>
  log: { info: (message: string) => void; error: (message: string) => void }
}

/** After this many failed runs the sweep leaves the order and the log says a person has to look (acrobot). */
export const SURPLUS_MAX_FAILURES = 3
export const SURPLUS_FAILURES_KEY = "gift_card_surplus_failures"

export const surplusFailuresOf = (order: Pick<SurplusOrder, "metadata">): number =>
  Number(order.metadata?.[SURPLUS_FAILURES_KEY] ?? 0) || 0

/** What each card gets back now: the order's negative total, out of what the cards still pay on it. Whole forints. */
export function surplusLinesOf(order: SurplusOrder): { reference: string; reference_id: string; amount: number }[] {
  if (order.total === null || order.total === undefined) return []
  const total = amountOf(order.total)
  if (!(Math.round(total) < 0)) return []
  let surplus = Math.round(-total)

  const paid = new Map<string, number>()
  for (const line of giftCardCredits(order.credit_lines)) {
    if (!line.reference_id) continue
    paid.set(line.reference_id, (paid.get(line.reference_id) ?? 0) + amountOf(line.amount))
  }
  const lines: { reference: string; reference_id: string; amount: number }[] = []
  for (const [card, still] of paid) {
    const back = Math.min(surplus, Math.floor(still))
    if (back < 1) continue
    lines.push({ reference: GIFT_CARD_CREDIT_REFERENCE, reference_id: card, amount: -back })
    surplus -= back
  }
  return lines
}

/** The negative lines on the order, each with the cart its card was redeemed for (the ledger's reference). */
export function writtenBackLinesOf(order: SurplusOrder): { lineId: string; card: string; cartId: string; amount: number }[] {
  const lines = giftCardCredits(order.credit_lines)
  return lines
    .filter((line) => amountOf(line.amount) < 0 && !!line.reference_id)
    .map((line) => {
      const cartId = lines.find((other) => other.reference_id === line.reference_id && typeof other.metadata?.cart_id === "string")
        ?.metadata?.cart_id
      if (typeof cartId !== "string")
        throw new Error(`the order's credit lines do not name the cart card ${line.reference_id} was redeemed for`)
      return { lineId: line.id, card: line.reference_id!, cartId, amount: Math.round(-amountOf(line.amount)) }
    })
}

/** The orders the sweep looks at: a card's credit, and either a surplus or a write-back whose ledger half may be missing. */
export const needsSurplusRun = (order: SurplusOrder): boolean => {
  const lines = giftCardCredits(order.credit_lines)
  if (!lines.length) return false
  return surplusLinesOf(order).length > 0 || lines.some((line) => amountOf(line.amount) < 0)
}

export type SurplusOutcome = "nothing" | "done" | "cancelled" | "failed"

/** NEVER THROWS: a failure is counted on the order and logged; the next run (the event or the sweep) takes it up again. */
export async function returnGiftCardSurplus(orderId: string, ops: SurplusOperations): Promise<SurplusOutcome> {
  let order: SurplusOrder | null = null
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
        const { repeated } = await ops.refundCard({
          gift_card_id: back.card,
          amount: back.amount,
          reference: back.cartId,
          key: `surplus:${orderId}:${back.lineId}`,
        })
        if (!repeated) ops.log.info(`Order ${orderId}: ${back.amount} of the surplus is back on gift card ${back.card}.`)
      }
      if (surplusFailuresOf(order)) await ops.setFailures(order, 0)
      return "done"
    })
  } catch (error) {
    const failed = order as SurplusOrder | null
    const failures = (failed ? surplusFailuresOf(failed) : 0) + 1
    const reason = error instanceof Error ? error.message : String(error)
    ops.log.error(
      failures >= SURPLUS_MAX_FAILURES
        ? `Order ${orderId}: the gift card surplus could not be written back ${failures} times (${reason}). The sweep does NOT try again: put it back by hand.`
        : `Order ${orderId}: the gift card surplus could not be written back (${reason}); it is tried again.`
    )
    if (failed) await ops.setFailures(failed, failures).catch(() => undefined)
    return "failed"
  }
}
