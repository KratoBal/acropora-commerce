import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { GIFT_CARD_SALE_OFF, GIFT_CARD_SALE_OFF_MESSAGE } from "../workflows/utils/gift-card-purchase"
import { giftCardSaleStopped } from "../workflows/utils/gift-card-purchase-guards"
import { giftCardCaptureAllowed } from "../workflows/utils/gift-card-purchase-operations"

const refuse = (res: MedusaResponse) =>
  void res.status(409).json({ type: "not_allowed", code: GIFT_CARD_SALE_OFF.code, message: GIFT_CARD_SALE_OFF_MESSAGE })

/**
 * NO MONEY IS HELD FOR A GIFT CARD THAT IS NOT ON SALE (card 7d973b2c). The card is confirmed in the browser BEFORE the order is placed, so
 * refusing only at the placement would leave a hold on the customer's card. A cart can carry the line from before the switch went off.
 *
 * Both doors to a payment stand here: `stripe-start` (the storefront's), and Medusa's own payment-sessions route on the cart's collection.
 */
export const giftCardSaleBeforeCardStart = async (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  if (await giftCardSaleStopped(req.params.id, req.scope)) return refuse(res)
  next()
}

export const giftCardSaleBeforeSession = async (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  // with the switch on nothing is read
  if (giftCardCaptureAllowed()) return next()
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "payment_collection",
    filters: { id: req.params.id },
    fields: ["id", "cart.id"],
  })
  const cartId = (data?.[0] as { cart?: { id?: string } | null } | undefined)?.cart?.id
  if (cartId && (await giftCardSaleStopped(cartId, req.scope))) return refuse(res)
  next()
}
