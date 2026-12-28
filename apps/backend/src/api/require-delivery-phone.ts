import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { DELIVERY_PHONE_MISSING_MESSAGE, refusesDeliveryPhone } from "../workflows/utils/delivery-phone"
import { loadDeliveryPhoneCart } from "../workflows/utils/load-delivery-phone-cart"
import { STRIPE_PROVIDER_ID } from "../workflows/utils/stripe-config"

const refuse = async (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
  cartId: string | undefined,
  when: "start_card_payment" | "place_order"
) => {
  const cart = cartId ? await loadDeliveryPhoneCart(req.scope, cartId) : null
  if (refusesDeliveryPhone(cart, when)) {
    res.status(400).json({ type: "not_allowed", message: DELIVERY_PHONE_MISSING_MESSAGE })
    return
  }
  next()
}

/** Before a PaymentIntent is made (`stripe-start`): no phone, no intent (`delivery-phone.ts`). */
export const phoneBeforeCardStart = (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) =>
  refuse(req, res, next, req.params.id, "start_card_payment")

/** Before an order is placed (`complete-split`; the card path passes: see `delivery-phone.ts`). */
export const phoneBeforePlaceOrder = (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) =>
  refuse(req, res, next, req.params.id, "place_order")

/** A Stripe session made directly on the payment collection is an intent too. Any other provider meets the net at placing. */
export const phoneBeforeCardSession = async (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  const providerId = (req.body as { provider_id?: unknown } | undefined)?.provider_id
  if (providerId !== STRIPE_PROVIDER_ID) {
    next()
    return
  }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "payment_collection", filters: { id: req.params.id }, fields: ["id", "cart.id"] })
  await refuse(req, res, next, (data?.[0] as any)?.cart?.id, "start_card_payment")
}
