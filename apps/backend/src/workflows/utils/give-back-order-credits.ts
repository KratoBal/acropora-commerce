import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { GIFT_CARD_MODULE } from "../../modules/gift-card"
import type GiftCardModuleService from "../../modules/gift-card/service"
import { LOYALTY_MODULE } from "../../modules/loyalty"
import type LoyaltyModuleService from "../../modules/loyalty/service"
import { amountOf, giftCardCredits, type CreditLineRow } from "./gift-card-credit"
import { loyaltyCredits, pointsOfCredit } from "./loyalty/loyalty-credit"
import { errorText } from "./error-text"

/**
 * WHAT AN ORDER GAVE UP WHEN IT WAS PAID, GIVEN BACK: the points the customer redeemed and the gift card's share. Two callers
 * share it, so one rule has one body: the `order.canceled` subscribers (a cancelled order) and the unsuccessful close of an
 * order Medusa cannot cancel (`cancel-on-unsuccessful-close.ts`: a parcel's fulfillment is open, or the order is completed).
 *
 * IDEMPOTENT ACROSS BOTH CALLERS, which is the point of sharing it: the points are keyed by the CART (`reverse:<cart>`, one
 * reversal per cart) and the card by the order and the credit line (`cancel:<order>:<line>`). A line's id changes with every
 * new order version, so what keeps a second give-back from making money is the card's ledger: it holds what is still out of
 * the redemption, and a give-back takes no more (`upToWhatIsLeft`).
 *
 * NEVER THROWS: a failure is logged with what to put back by hand. `cause` is only the log's word for why ("cancelled" for
 * the subscribers). The number returned is the credit lines that are NOW given back (done here, or already done before): 0 means
 * nothing moved, which the unsuccessful close needs to know (it denies the reopening only when something moved).
 */
export type GiveBackCause = "cancelled" | "closed unsuccessfully (not cancelled)"

export async function giveBackLoyaltyPoints(
  container: Pick<MedusaContainer, "resolve">,
  orderId: string,
  cause: GiveBackCause = "cancelled",
): Promise<number> {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "order",
    fields: ["id", "credit_lines.*"],
    filters: { id: orderId },
  })
  // the redemption only: a negative line records a surplus that already went back (card b5677bad)
  const credits = loyaltyCredits((data[0] as { credit_lines?: CreditLineRow[] | null } | undefined)?.credit_lines).filter(
    (line) => amountOf(line.amount) > 0
  )
  if (!credits.length) return 0

  const loyalty = container.resolve<LoyaltyModuleService>(LOYALTY_MODULE)
  let given = 0
  for (const line of credits) {
    const cartId = line.metadata?.cart_id
    try {
      if (!line.reference_id || typeof cartId !== "string")
        throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "the credit line does not name its customer or its cart")
      const result = await loyalty.reversePointsRedemption({
        customer_id: line.reference_id,
        cart_id: cartId,
        order_id: orderId,
      })
      given += 1
      logger.info(
        `Order ${orderId} ${cause}: ${result.points} points back to customer ${line.reference_id}${
          result.repeated ? " (already done)" : ""
        }.`,
      )
    } catch (error) {
      logger.error(
        `Order ${orderId} ${cause}, but its points (${pointsOfCredit(line)}, customer ${
          line.reference_id ?? "?"
        }) could not be put back: ${errorText(error)}. Put them back by hand.`,
      )
    }
  }
  return given
}

export async function giveBackGiftCardShare(
  container: Pick<MedusaContainer, "resolve">,
  orderId: string,
  cause: GiveBackCause = "cancelled",
): Promise<number> {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "order",
    fields: ["id", "credit_lines.*"],
    filters: { id: orderId },
  })
  // the redemptions only: a negative line records a surplus that already went back to the card (card d305e78a)
  const credits = giftCardCredits((data[0] as { credit_lines?: CreditLineRow[] | null } | undefined)?.credit_lines).filter(
    (line) => amountOf(line.amount) > 0
  )
  if (!credits.length) return 0

  const giftCards = container.resolve<GiftCardModuleService>(GIFT_CARD_MODULE)
  let given = 0
  for (const line of credits) {
    const cartId = line.metadata?.cart_id
    try {
      if (!line.reference_id || typeof cartId !== "string")
        throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "the credit line does not name its card or its cart")
      const result = await giftCards.refundGiftCard({
        gift_card_id: line.reference_id,
        amount: amountOf(line.amount),
        reference: cartId,
        key: `cancel:${orderId}:${line.id}`,
        // what the card's ledger still holds: less than the line once a surplus went back
        upToWhatIsLeft: true,
      })
      given += 1
      logger.info(
        `Order ${orderId} ${cause}: ${result.refunded} back on gift card ${line.reference_id}${
          result.repeated ? " (already done)" : ""
        }.`,
      )
    } catch (error) {
      logger.error(
        `Order ${orderId} ${cause}, but its gift card share (${amountOf(line.amount)}, card ${
          line.reference_id ?? "?"
        }) could not be put back: ${errorText(error)}. Put it back by hand.`,
      )
    }
  }
  return given
}
