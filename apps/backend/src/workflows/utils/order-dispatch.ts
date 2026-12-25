import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { ORDER_BUSINESS_STATUS_MODULE } from "../../modules/order-business-status"
import type OrderBusinessStatusModuleService from "../../modules/order-business-status/service"
import { isCalledOff } from "./order-refunds"
import { trackingOf } from "./order-tracking"

/**
 * AN ORDER CALLED OFF BEFORE ANYTHING LEFT THE SHOP (card 89160116): the customer never had goods, so there is nothing to
 * withdraw from and no parcel to report. The pages leave those two buttons out, and the routes refuse them (410).
 *
 * WHAT COUNTS AS LEFT, ANY ONE IS ENOUGH: a shipped or delivered fulfillment, a parcel number the shop was told of, or the
 * status "Kiszállítás" or "Megrendelés lezárva" anywhere in the order's history, or a Medusa order that is completed. "Átvehető" does not: the goods are still in
 * the store. IN DOUBT THE ANSWER IS NO (an unreadable order too): a button shown for nothing costs a message, a button
 * withheld may take a right away.
 */
const LEFT_THE_SHOP = new Set(["out_for_delivery", "closed"])

export type DispatchFacts = {
  id: string
  status?: string | null
  metadata?: Record<string, unknown> | null
  fulfillments?: ({ shipped_at?: unknown; delivered_at?: unknown } | null)[] | null
}

export const cancelledBeforeDispatch = (order: DispatchFacts, business: string | null, history: readonly string[]): boolean =>
  isCalledOff(order, business) &&
  order.status !== "completed" &&
  !(order.fulfillments ?? []).some((row) => !!row && (!!row.shipped_at || !!row.delivered_at)) &&
  !trackingOf(order.metadata) &&
  !history.some((status) => LEFT_THE_SHOP.has(status))

/** The same, read for one order. Never throws. */
export const cancelledBeforeDispatchOf = async (container: MedusaContainer, orderId: string): Promise<boolean> => {
  try {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "order",
      filters: { id: orderId },
      fields: ["id", "status", "metadata", "fulfillments.shipped_at", "fulfillments.delivered_at"],
    })
    const order = data?.[0] as DispatchFacts | undefined
    if (!order || order.id !== orderId) return false
    let business: string | null = null
    let history: string[] = []
    try {
      const found = await container
        .resolve<OrderBusinessStatusModuleService>(ORDER_BUSINESS_STATUS_MODULE)
        .retrieveOrderBusinessStatusForOrder(orderId)
      business = String(found.status.status)
      history = found.history.map((row) => String(row.to_status))
    } catch (error) {
      // an order without a business status yet has no history to look at
      if (!(error instanceof MedusaError && error.type === MedusaError.Types.NOT_FOUND)) throw error
    }
    return cancelledBeforeDispatch(order, business, history)
  } catch (error) {
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER) as { warn(message: string): void }
    logger.warn(`order ${orderId}: whether it was dispatched could not be read (${(error as Error)?.name ?? "error"})`)
    return false
  }
}

/** The refusal's body, one for every route: the page words it by the 410. */
export const CANCELLED_BEFORE_DISPATCH = {
  type: "order_cancelled",
  message: "Ezt a rendelést lemondtuk, mielőtt elhagyta volna a boltot, ezért ehhez nem tudunk nyilatkozatot vagy bejelentést fogadni.",
} as const
