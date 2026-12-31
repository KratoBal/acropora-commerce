import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import {
  PAYMENT_ROLE_PROVIDER_ENV,
  onlineCardProviderIds,
} from "../../../../../workflows/utils/payment-providers"
import { completeSplitCart } from "../../../../../workflows/utils/split-completion"
import { splitCompletionOperations } from "../../../../../workflows/utils/split-completion-operations"
import { isInsufficientInventory, soldMessage, notEnoughMessage } from "../../../../../workflows/utils/sold-lines"
import { shortageOfCart } from "../../../../../workflows/utils/sold-lines-of-cart"
import { resolveShippingOptionRoleBindings } from "../../../../../workflows/utils/shipping-option-roles"
import {
  GIFT_CARD_MIXED_CART_MESSAGE,
  giftCardCredits,
  type CreditLineRow,
} from "../../../../../workflows/utils/gift-card-credit"
import { resolveCartShippingClass } from "../../../../../workflows/utils/resolve-cart-shipping-class"

/** A cart that would split in two and carries a gift card (card 495c0007; acrobot 56682: not in this version). */
async function mixedCartWithGiftCard(scope: MedusaRequest["scope"], cartId: string): Promise<boolean> {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "cart",
    fields: ["id", "credit_lines.*", "items.id", "items.variant_id", "items.requires_shipping"],
    filters: { id: cartId },
  })
  const cart = data[0] as
    | {
        credit_lines?: CreditLineRow[] | null
        items?: { id?: string | null; variant_id?: string | null; requires_shipping?: boolean | null }[] | null
      }
    | undefined
  if (!cart || !giftCardCredits(cart.credit_lines).length) return false
  const { split_line_ids } = await resolveCartShippingClass(cart, scope)
  return split_line_ids.length > 0
}

/**
 * POST /store/carts/:id/complete-split
 *
 * Places a cart (P4-2a2). A mixed cart becomes two orders, the shipped one and
 * a pickup one, linked both ways in metadata; any other cart becomes one
 * order, exactly as `/store/carts/:id/complete` would make it. The storefront
 * calls this instead of the core route, which refuses a mixed cart
 * (`assertCartNotMixed`).
 *
 * The answer lists the orders, the shipped one first. `pending_pickup_cart_id`
 * is set when the shipped order exists but the pickup one does not yet:
 * calling again finishes it, and never makes a second shipped order.
 *
 * `payment_intent` in the body (the 3-D Secure return, which places without a
 * press): placed only if that is still the cart's card payment.
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const cartId = req.params.id
  const paymentIntent = (req.body as { payment_intent?: unknown } | undefined)?.payment_intent

  const storePickup = resolveShippingOptionRoleBindings().find(
    (binding) => binding.env === "ACROPORA_SO_PICKUP"
  )

  if (!storePickup) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "The store pickup option is not bound"
    )
  }

  // a gift card does not pay a mixed cart in this first version (acrobot 56682): the store route refuses the code on
  // one, and this refuses a cart that became mixed after the code was applied
  if (await mixedCartWithGiftCard(req.scope, cartId))
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, GIFT_CARD_MIXED_CART_MESSAGE)

  let result: Awaited<ReturnType<typeof completeSplitCart>>
  try {
    result = await completeSplitCart(
      cartId,
      splitCompletionOperations(req.scope, {
        storePickupOptionId: storePickup.id,
      }),
      {
        payAtStoreProviderId:
          process.env[PAYMENT_ROLE_PROVIDER_ENV.PAY_AT_STORE]?.trim() ?? "",
        onlineCardProviderIds: onlineCardProviderIds(),
      },
      typeof paymentIntent === "string" && paymentIntent ? { paymentIntent } : undefined
    )
  } catch (error) {
    // A shortage is named, so the storefront can say so: a unique piece sold while it was in the cart (V2.5), else the
    // products there is not enough of (card 1451a856). Any other failure goes on unchanged.
    if (isInsufficientInventory(error)) {
      const { sold, short } = await shortageOfCart(req.scope, cartId)
      if (sold.length > 0)
        throw new MedusaError(MedusaError.Types.NOT_ALLOWED, soldMessage(sold))
      if (short.length > 0)
        throw new MedusaError(MedusaError.Types.NOT_ALLOWED, notEnoughMessage(short))
    }
    throw error
  }

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: orders } = await query.graph({
    entity: "order",
    filters: { id: result.order_ids },
    fields: ["id", "display_id"],
  })

  res.json({
    orders: result.order_ids.map((id) => ({
      id,
      display_id:
        (orders ?? []).find((order: any) => order.id === id)?.display_id ?? null,
    })),
    pending_pickup_cart_id: result.pending_pickup_cart_id,
  })
}
