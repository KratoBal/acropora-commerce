import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { onlineCardProviderIds } from "../../../../../workflows/utils/payment-providers"
import { resolveShippingOptionRoleBindings } from "../../../../../workflows/utils/shipping-option-roles"
import { rejoinAndClearSharedSplit } from "../../../../../workflows/utils/split-completion"
import { sharedPaymentOperations } from "../../../../../workflows/utils/split-completion-operations"

/**
 * POST /store/carts/:id/stripe-rejoin
 *
 * A SHARED STRIPE PAYMENT THAT DID NOT HAPPEN (the card was refused, or the
 * customer turned back after `stripe-start`). The pickup lines go back to the
 * cart the customer chose them in, and both carts' payment sessions are
 * dropped: the shipped session's drop cancels the joint PaymentIntent, so no
 * hold stays on the card; the pickup session's drop touches nothing (it only
 * joined). Then any payment method can be chosen again, on the whole cart.
 *
 * Also called after a placement refused once the card was confirmed. Safe on a
 * cart that is not split, completed, or not shared: nothing moves.
 * `{ release_card: true }` is sent after a placement refused once the card was
 * confirmed: then the hold of a cart that shares nothing is released too, under
 * the same lock. Without it such a cart is left alone.
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const storePickup = resolveShippingOptionRoleBindings().find(
    (binding) => binding.env === "ACROPORA_SO_PICKUP"
  )

  if (!storePickup) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "The store pickup option is not bound"
    )
  }

  const releaseCard = (req.body as { release_card?: unknown } | undefined)?.release_card === true

  // `order_id`: the cart is already an order (the webhook placed it), so nothing was touched
  res.json(
    await rejoinAndClearSharedSplit(
      req.params.id,
      sharedPaymentOperations(req.scope, { storePickupOptionId: storePickup.id }),
      releaseCard ? { providerIds: onlineCardProviderIds() } : undefined
    )
  )
}
