import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { isSharedCardPayment, stripeShareFactsOf } from "../../modules/stripe-capture/share"
import { closedUnsuccessfullyOf } from "./closed-unsuccessfully"
import { ALERT_AFTER_MINUTES, retryStoppedOf } from "./pickup-retry"
import { PARENT_CART_METADATA_KEY, PICKUP_CART_METADATA_KEY } from "./split-completion"
import { sameName } from "./same-name"
import { DEFAULT_VARIANT_FIELDS, isOnlyDefaultVariant } from "./default-variant"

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
 *   cart after a failed placement and the emptied pickup cart stayed linked;
 *   but with a live shared card hold that is `contact`, without lines);
 * - `preparing`: no pickup order yet, for less than `ALERT_AFTER_MINUTES` (the
 *   time the retry job has before the shop is alerted, the same constant);
 * - `contact`: longer than that, or a person stopped the retry;
 * - `done`: the pickup order exists.
 *
 * `card_held`: paid together by card (P4-3c), so the customer's bank shows a
 * hold of BOTH parts, more than the page's total. The pickup part cannot be
 * taken while its order is missing (`captureSharedStripePayment` refuses), and
 * the page says so. Read from the shipped order's live payment, so it is gone
 * once a person releases the hold.
 */
export type PickupStateLine = { title: string; quantity: number }

export type PickupState =
  | { state: "none" }
  | { state: "preparing" | "contact"; items: PickupStateLine[]; card_held: boolean }
  | { state: "done"; order_id: string }

type CartFacts = {
  id: string
  metadata?: Record<string, unknown> | null
  completed_at?: string | Date | null
  items?:
    | ({
        product_title?: string | null
        variant_title?: string | null
        title?: string | null
        quantity?: unknown
      } | null)[]
    | null
}

export type PickupStateOperations = {
  /** The cart an order was made from, or null. */
  cartOfOrder(orderId: string): Promise<string | null>
  cart(cartId: string): Promise<CartFacts | null>
  /** The order made from a cart, or null. */
  orderOfCart(cartId: string): Promise<string | null>
  /** The order has a live card payment that also covers the other part of a mixed cart. */
  sharedCardHold(orderId: string): Promise<boolean>
  /** Canceled in Medusa, or closed as unsuccessful. */
  orderCalledOff(orderId: string): Promise<boolean>
}

const MINUTE_MS = 60 * 1000

/** The product's name, with the variant when it says something (two sizes must not read the same). */
const lineTitle = (line: { product_title?: string | null; variant_title?: string | null; title?: string | null; variant?: unknown }) => {
  const product = (line.product_title ?? line.title ?? "").trim()
  const variant = (line.variant_title ?? "").trim()
  if (!variant || sameName(variant, product) || /^default( (variant|title))?$/i.test(variant) || isOnlyDefaultVariant(line.variant)) return product
  return `${product} (${variant})`
}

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
    line ? [{ title: lineTitle(line), quantity: Number(line.quantity ?? 1) }] : []
  )
  if (!items.length) {
    // placed, and the shared card payment still holds the emptied part (its link is kept then): a person has to sort it out
    return parent.completed_at && (await ops.sharedCardHold(orderId))
      ? { state: "contact", items: [], card_held: true }
      : { state: "none" }
  }

  const calledOff = await ops.orderCalledOff(orderId)
  const since = parent.completed_at ? new Date(parent.completed_at).getTime() : now.getTime()
  const late = now.getTime() - since >= ALERT_AFTER_MINUTES * MINUTE_MS
  return {
    // a called-off order's pickup part is not going to be made
    state: calledOff || late || retryStoppedOf(parent.metadata) ? "contact" : "preparing",
    items,
    card_held: await ops.sharedCardHold(orderId),
  }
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
        fields: [
          "id",
          "metadata",
          "completed_at",
          "items.product_title",
          "items.variant_title",
          ...DEFAULT_VARIANT_FIELDS,
          "items.title",
          "items.quantity",
        ],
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
    orderCalledOff: async (orderId) => {
      const { data } = await query.graph({ entity: "order", filters: { id: orderId }, fields: ["canceled_at"] })
      if ((data?.[0] as { canceled_at?: unknown } | undefined)?.canceled_at) return true
      return (await closedUnsuccessfullyOf(container, [orderId])).has(orderId)
    },
    sharedCardHold: async (orderId) => {
      const { data } = await query.graph({
        entity: "order",
        filters: { id: orderId },
        fields: ["payment_collections.payments.data", "payment_collections.payments.canceled_at"],
      })
      type Payment = { data?: unknown; canceled_at?: unknown } | null
      const order = data?.[0] as { payment_collections?: ({ payments?: Payment[] | null } | null)[] | null } | undefined
      return (order?.payment_collections ?? [])
        .flatMap((collection) => collection?.payments ?? [])
        .some((payment) => !!payment && !payment.canceled_at && isSharedCardPayment(stripeShareFactsOf(payment.data)))
    },
  }
}
