import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { refuseCreditOnMixedCart, refusePointsWithoutBalance } from "../../../../../workflows/utils/cart-credit-guard"
import { seenTotalOf } from "../../../../../workflows/utils/cart-price-guard"
import {
  onlineCardProviderIds,
  stripeMixedCartEnabled,
} from "../../../../../workflows/utils/payment-providers"
import { resolveShippingOptionRoleBindings } from "../../../../../workflows/utils/shipping-option-roles"
import { STRIPE_SHARE, startCardPayment } from "../../../../../workflows/utils/split-completion"
import { sharedPaymentOperations } from "../../../../../workflows/utils/split-completion-operations"
import { notEnoughMessage, soldMessage } from "../../../../../workflows/utils/sold-lines"
import { shortageOfCart } from "../../../../../workflows/utils/sold-lines-of-cart"
import { STRIPE_PROVIDER_ID } from "../../../../../workflows/utils/stripe-config"

/**
 * POST /store/carts/:id/stripe-start
 *
 * The card payment of a mixed cart (Balázs, 2026-10-01: one Stripe payment
 * for both orders). A mixed cart is split BEFORE the
 * card is confirmed, and one PaymentIntent covers both carts (the shipped
 * cart's session starts it, the pickup cart's session joins it); a cart that
 * is not split gets its own intent. The storefront then confirms the card on
 * the shipped cart's session. The provider, the amounts and the split are the
 * server's; the request carries the cart id and `seen_total`, the total the
 * page showed: any other total, or none, starts nothing (`refuseUnseenTotal`).
 *
 * Stripe by name, and only when it is listed for the card role: not listed
 * means not configured. A mixed cart only with ACROPORA_STRIPE_MIXED_CART=true
 * (the lock, `stripeMixedCartEnabled`).
 *
 * The stock is asked first, so a cart that cannot be placed is refused by name before any intent or hold exists (card
 * 6f5b8911). A read that fails answers nothing and the start goes on: the completion checks again.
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

  const { sold, short } = await shortageOfCart(req.scope, req.params.id)
  if (sold.length || short.length) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      sold.length ? soldMessage(sold) : notEnoughMessage(short)
    )
  }

  // both before the split and before the card is held
  await refuseCreditOnMixedCart(req.scope, req.params.id)
  await refusePointsWithoutBalance(req.scope, req.params.id)

  const started = await startCardPayment(
    req.params.id,
    sharedPaymentOperations(req.scope, { storePickupOptionId: storePickup.id }),
    {
      providerId: onlineCardProviderIds().includes(STRIPE_PROVIDER_ID)
        ? STRIPE_PROVIDER_ID
        : "",
      share: STRIPE_SHARE,
      allowSplit: stripeMixedCartEnabled(),
      seenTotal: seenTotalOf(req.body),
    }
  )

  res.json(started)
}
