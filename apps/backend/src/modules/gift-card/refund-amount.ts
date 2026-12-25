import { MedusaError } from "@medusajs/framework/utils"

/**
 * HOW MUCH A REFUND PUTS BACK: never more than what is left of the redemption (redeemed minus refunded), so a refund cannot
 * make money (barracuda, #813). `upToWhatIsLeft` (card d305e78a): a cancellation gives back what is still out, which is less
 * than the order's credit once a surplus went back to the card; without it, asking for too much is refused.
 */
export function refundAmountOf(input: {
  requested: number
  redeemed: number
  refunded: number
  upToWhatIsLeft?: boolean
}): number {
  const left = input.redeemed - input.refunded
  if (input.requested <= left) return input.requested
  if (input.upToWhatIsLeft) return Math.max(0, left)
  throw new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    `A visszatérítés több lenne, mint ami a beváltásból még visszajár (${left}).`
  )
}
