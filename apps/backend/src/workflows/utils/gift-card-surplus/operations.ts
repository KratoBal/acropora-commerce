import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createOrderCreditLinesWorkflow } from "@medusajs/medusa/core-flows"

import { GIFT_CARD_MODULE } from "../../../modules/gift-card"
import type GiftCardModuleService from "../../../modules/gift-card/service"
import { ORDER_BUSINESS_STATUS_MODULE } from "../../../modules/order-business-status"
import {
  needsSurplusRun,
  SURPLUS_FAILURES_KEY,
  SURPLUS_MAX_FAILURES,
  surplusFailuresOf,
  type SurplusOperations,
  type SurplusOrder,
} from "./surplus"

const ORDER_FIELDS = ["id", "status", "total", "metadata", "credit_lines.*"]

export const surplusOperations = (container: MedusaContainer): SurplusOperations => {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  return {
    load: async (orderId) => {
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const { data } = await query.graph({ entity: "order", filters: { id: orderId }, fields: ORDER_FIELDS })
      return (data?.[0] as SurplusOrder | undefined) ?? null
    },
    businessStatus: async (orderId) => {
      const statuses = container.resolve(ORDER_BUSINESS_STATUS_MODULE) as {
        listOrderBusinessStatusModels: (filters: { order_id: string }) => Promise<{ status?: string | null }[]>
      }
      const [row] = await statuses.listOrderBusinessStatusModels({ order_id: orderId })
      return row?.status ?? null
    },
    addCreditLines: async (orderId, lines) => {
      await createOrderCreditLinesWorkflow(container).run({ input: { id: orderId, credit_lines: lines } as never })
    },
    refundCard: (input) => container.resolve<GiftCardModuleService>(GIFT_CARD_MODULE).refundGiftCard(input),
    setFailures: async (orderId, failures) => {
      const orders = container.resolve(Modules.ORDER) as {
        updateOrders(data: { id: string; metadata: Record<string, unknown> }[]): Promise<unknown>
      }
      // only this key: the module merges it, and writing back a copy read earlier would undo what others wrote meanwhile
      await orders.updateOrders([{ id: orderId, metadata: { [SURPLUS_FAILURES_KEY]: failures } }])
    },
    lock: (orderId, job) =>
      container.resolve(Modules.LOCKING).execute(`gift-card-surplus:${orderId}`, job, { timeout: 60 }),
    log: { info: (message) => logger.info(message), error: (message) => logger.error(message) },
  }
}

/** The orders changed since `since` that a run has something to do with, without the ones given up on. */
export const surplusCandidates = async (container: MedusaContainer, since: Date): Promise<string[]> => {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const ids: string[] = []
  for (let skip = 0; ; skip += 200) {
    const { data } = await query.graph({
      entity: "order",
      filters: { updated_at: { $gte: since } },
      fields: ORDER_FIELDS,
      pagination: { skip, take: 200, order: { updated_at: "ASC" } },
    })
    for (const order of (data ?? []) as SurplusOrder[])
      if (needsSurplusRun(order) && surplusFailuresOf(order) < SURPLUS_MAX_FAILURES) ids.push(order.id)
    if (!data || data.length < 200) return ids
  }
}
