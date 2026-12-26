import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { ALERT_AFTER_MINUTES, retryStoppedOf } from "./pickup-retry"
import { PARENT_CART_METADATA_KEY, PICKUP_CART_METADATA_KEY } from "./split-completion"

/**
 * WHERE THE PICKUP HALF OF A MIXED CART STANDS, FOR THE CUSTOMER (card
 * a4be01b3). The confirmation page of the shipped order looked complete while
 * the pickup order did not exist, and the customer had no way to know.
 *
 * THE SOURCE IS THE SHIPPED ORDER'S CART, which the server wrote itself
 * (`createPickupCart`; a client cannot write these keys,
 * refuse-client-cart-metadata.ts): not the storefront's cookie and not the
 * order's metadata, which names the pickup order only once it exists.
 *
 * THE ANSWER CARRIES NO REASON: the customer learns that the pickup part is
 * being made or that the shop will get in touch, never why.
 *
 * - `none`: nothing to say (no mixed cart, or the pickup lines went back to the
 *   cart after a failed placement and the emptied pickup cart stayed linked);
 * - `preparing`: no pickup order yet, for less than `ALERT_AFTER_MINUTES` (the
 *   time the retry job has before the shop is alerted, the same constant);
 * - `contact`: longer than that, or a person stopped the retry;
 * - `done`: the pickup order exists.
 */
export type PickupStateLine = { title: string; quantity: number }

export type PickupState =
  | { state: "none" }
  | { state: "preparing" | "contact"; items: PickupStateLine[] }
  | { state: "done"; order_id: string }

type CartFacts = {
  id: string
  metadata?: Record<string, unknown> | null
  completed_at?: string | Date | null
  items?: ({ product_title?: string | null; title?: string | null; quantity?: unknown } | null)[] | null
}

export type PickupStateOperations = {
  /** The cart an order was made from, or null. */
  cartOfOrder(orderId: string): Promise<string | null>
  cart(cartId: string): Promise<CartFacts | null>
  /** The order made from a cart, or null. */
  orderOfCart(cartId: string): Promise<string | null>
}

const MINUTE_MS = 60 * 1000

export const computePickupState = async (
  ops: PickupStateOperations,
  orderId: string,
  now: Date = new Date()
): Promise<PickupState> => {
  const cartId = await ops.cartOfOrder(orderId)
  const parent = cartId ? await ops.cart(cartId) : null
  const pickupId = parent?.metadata?.[PICKUP_CART_METADATA_KEY]
  if (!parent || typeof pickupId !== "string" || !pickupId) return { state: "none" }

  const pickup = await ops.cart(pickupId)
  // the link from both sides, as the split and the retry job check it
  if (!pickup || pickup.metadata?.[PARENT_CART_METADATA_KEY] !== parent.id) return { state: "none" }

  if (pickup.completed_at) {
    const pickupOrderId = await ops.orderOfCart(pickup.id)
    if (pickupOrderId) return { state: "done", order_id: pickupOrderId }
  }

  const items = (pickup.items ?? []).flatMap((line) =>
    line ? [{ title: line.product_title ?? line.title ?? "", quantity: Number(line.quantity ?? 1) }] : []
  )
  if (!items.length) return { state: "none" }

  const since = parent.completed_at ? new Date(parent.completed_at).getTime() : now.getTime()
  const late = now.getTime() - since >= ALERT_AFTER_MINUTES * MINUTE_MS
  return { state: late || retryStoppedOf(parent.metadata) ? "contact" : "preparing", items }
}

export const pickupStateOperations = (container: MedusaContainer): PickupStateOperations => {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  return {
    cartOfOrder: async (orderId) => {
      const { data } = await query.graph({
        entity: "order_cart",
        filters: { order_id: orderId },
        fields: ["cart_id"],
      })
      return (data?.[0] as { cart_id?: string } | undefined)?.cart_id ?? null
    },
    cart: async (cartId) => {
      const { data } = await query.graph({
        entity: "cart",
        filters: { id: cartId },
        fields: ["id", "metadata", "completed_at", "items.product_title", "items.title", "items.quantity"],
      })
      return (data?.[0] as CartFacts | undefined) ?? null
    },
    orderOfCart: async (cartId) => {
      const { data } = await query.graph({
        entity: "order_cart",
        filters: { cart_id: cartId },
        fields: ["order_id"],
      })
      return (data?.[0] as { order_id?: string } | undefined)?.order_id ?? null
    },
  }
}
