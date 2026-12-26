import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { ORDER_BUSINESS_STATUS_MODULE } from "../../modules/order-business-status"
import type OrderBusinessStatusModuleService from "../../modules/order-business-status/service"
import { isSharedCardPayment, stripeShareFactsOf } from "../../modules/stripe-capture/share"
import { CANCEL_ON_STATUS } from "./cancel-on-unsuccessful-close"
import { PARENT_CART_METADATA_KEY, PICKUP_CART_METADATA_KEY } from "./split-completion"

/**
 * A SHIPPED ORDER CLOSED AS UNSUCCESSFUL WHOSE PICKUP ORDER IS STILL ALIVE
 * (card 04d5ffc8; barracuda on commerce #1286 and #1289). Listed only where
 * somebody has something to do:
 *
 * - the two were paid together by card and nothing was taken on the pickup
 *   order: the shop could hand the animal over unpaid;
 * - or the pickup order was made AFTER the close: a close that cannot cancel
 *   takes no lock against the completion, so one that runs in those seconds
 *   leaves an order nobody expects.
 *
 * NOT a returned parcel (the card took both parts at shipment, a cash pickup is
 * paid at the counter), and NOT a customer who dropped only the parcel.
 *
 * "ALIVE": the pickup order is not canceled, and its business status is neither
 * closed nor closed as unsuccessful.
 */
export type LivePickup = {
  order_id: string
  display_id: number | null
  parent_cart_id: string
  pickup_cart_id: string
  pickup_order: { order_id: string; display_id: number | null }
  /** When the shipped order was closed (its status row's last change). */
  closed_at: Date
  /** Paid together by card and nothing was taken on the pickup order. */
  card_unpaid: boolean
}

const PICKUP_DONE: readonly string[] = [CANCEL_ON_STATUS, "closed"]

type StatusRow = { order_id?: string; status?: string; updated_at?: string | Date }
type LinkRow = {
  order_id?: string
  cart_id?: string
  order?: { display_id?: number | null; canceled_at?: unknown; created_at?: string | Date | null } | null
  cart?: { id?: string; metadata?: Record<string, unknown> | null } | null
}
type Payment = { data?: unknown; captures?: ({ amount?: unknown } | null)[] | null } | null

export const closedWithLivePickup = async (container: MedusaContainer, since: Date): Promise<LivePickup[]> => {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const statuses = container.resolve<OrderBusinessStatusModuleService>(ORDER_BUSINESS_STATUS_MODULE)

  const closed = (await statuses.listOrderBusinessStatusModels(
    { status: CANCEL_ON_STATUS, updated_at: { $gte: since } },
    { take: null }
  )) as StatusRow[]
  const closedAt = new Map(closed.flatMap((row) => (row.order_id ? [[row.order_id, new Date(row.updated_at ?? 0)]] : [])))
  if (!closedAt.size) return []

  const { data: shipped } = await query.graph({
    entity: "order_cart",
    filters: { order_id: Array.from(closedAt.keys()) },
    fields: ["order_id", "order.display_id", "cart.id", "cart.metadata"],
  })
  const parents = (shipped as LinkRow[]).flatMap((row) => {
    const pickupCartId = row.cart?.metadata?.[PICKUP_CART_METADATA_KEY]
    return row.order_id && row.cart?.id && typeof pickupCartId === "string" && pickupCartId
      ? [{ orderId: row.order_id, displayId: row.order?.display_id ?? null, cartId: row.cart.id, pickupCartId }]
      : []
  })
  if (!parents.length) return []

  const { data: pickups } = await query.graph({
    entity: "order_cart",
    filters: { cart_id: parents.map((parent) => parent.pickupCartId) },
    fields: ["cart_id", "order_id", "order.display_id", "order.canceled_at", "order.created_at", "cart.metadata"],
  })
  const pickupOf = new Map((pickups as LinkRow[]).map((row) => [row.cart_id, row]))
  const made = parents.flatMap((parent) => {
    const pickup = pickupOf.get(parent.pickupCartId)
    // the link from both sides, as the split and the retry job check it
    if (!pickup?.order_id || pickup.order?.canceled_at) return []
    if (pickup.cart?.metadata?.[PARENT_CART_METADATA_KEY] !== parent.cartId) return []
    const madeAt = new Date(pickup.order?.created_at ?? 0)
    return [{ ...parent, madeAt, pickup: { order_id: pickup.order_id, display_id: pickup.order?.display_id ?? null } }]
  })
  if (!made.length) return []

  const pickupStatuses = (await statuses.listOrderBusinessStatusModels(
    { order_id: made.map((row) => row.pickup.order_id) },
    { take: null }
  )) as StatusRow[]
  const done = new Set(pickupStatuses.flatMap((row) => (PICKUP_DONE.includes(row.status ?? "") ? [row.order_id] : [])))
  const alive = made.filter((row) => !done.has(row.pickup.order_id))
  if (!alive.length) return []

  // the PICKUP order's own payments: a difference paid on the shipped one does not pay the pickup part
  const { data: orders } = await query.graph({
    entity: "order",
    filters: { id: alive.map((row) => row.pickup.order_id) },
    fields: ["id", "payment_collections.payments.data", "payment_collections.payments.captures.amount"],
  })
  type OrderRow = { id: string; payment_collections?: ({ payments?: Payment[] | null } | null)[] | null }
  const unpaid = new Set(
    (orders as OrderRow[]).flatMap((order) => {
      // a released hold is nothing taken either: the counter still has to be paid
      const shared = (order.payment_collections ?? [])
        .flatMap((collection) => collection?.payments ?? [])
        .filter((payment) => !!payment && isSharedCardPayment(stripeShareFactsOf(payment.data)))
      const taken = shared.some((payment) => (payment?.captures ?? []).some((capture) => Number(capture?.amount ?? 0) > 0))
      return shared.length && !taken ? [order.id] : []
    })
  )

  return alive.flatMap((row) => {
    const closed = closedAt.get(row.orderId)!
    const cardUnpaid = unpaid.has(row.pickup.order_id)
    if (!cardUnpaid && !(row.madeAt > closed)) return []
    return [
      {
        order_id: row.orderId,
        display_id: row.displayId,
        parent_cart_id: row.cartId,
        pickup_cart_id: row.pickupCartId,
        pickup_order: row.pickup,
        closed_at: closed,
        card_unpaid: cardUnpaid,
      },
    ]
  })
}
