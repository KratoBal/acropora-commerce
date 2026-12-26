import type { MedusaContainer } from "@medusajs/framework/types"

import { ORDER_BUSINESS_STATUS_MODULE } from "../../modules/order-business-status"
import type OrderBusinessStatusModuleService from "../../modules/order-business-status/service"
import { CANCEL_ON_STATUS } from "./cancel-on-unsuccessful-close"

/**
 * WHICH OF THESE ORDERS ARE CLOSED AS UNSUCCESSFUL. The close does not always
 * cancel the order in Medusa (an order with a fulfillment, or a completed one:
 * `cancel-on-unsuccessful-close.ts`), so `canceled_at` alone misses a purchase
 * the shop has already given up on.
 */
export const closedUnsuccessfullyOf = async (
  container: MedusaContainer,
  orderIds: string[]
): Promise<Set<string>> => {
  if (!orderIds.length) return new Set()
  const service = container.resolve<OrderBusinessStatusModuleService>(ORDER_BUSINESS_STATUS_MODULE)
  const rows = (await service.listOrderBusinessStatusModels(
    { order_id: orderIds },
    { take: orderIds.length }
  )) as { order_id?: string; status?: string }[]
  return new Set(rows.flatMap((row) => (row.status === CANCEL_ON_STATUS && row.order_id ? [row.order_id] : [])))
}
