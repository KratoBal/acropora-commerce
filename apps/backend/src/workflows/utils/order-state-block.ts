import type { OrderBusinessStatus } from "../../modules/order-business-status/types"
import { SPLITTABLE_STATUSES } from "./order-split/plan"

/**
 * WHETHER A PLACED ORDER'S CONTENT CAN STILL CHANGE, by its state alone: not canceled, no parcel gone, and before
 * Kiszállítás. The shipping method change and the custom line ask this the same way; what the money allows is each one's own.
 */
export type OrderStateFacts = {
  status: string
  business_status: OrderBusinessStatus | null
  fulfillments: Array<{ id: string; canceled_at?: unknown } | null> | null
}

export type OrderStateBlock = "canceled" | "fulfilled" | "status"

export const orderStateBlock = (order: OrderStateFacts): OrderStateBlock | null => {
  if (order.status === "canceled") return "canceled"
  if ((order.fulfillments ?? []).some((f) => f && !f.canceled_at)) return "fulfilled"
  if (!order.business_status || !SPLITTABLE_STATUSES.includes(order.business_status)) return "status"
  return null
}
