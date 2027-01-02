import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { orderEditAddNewItemWorkflow } from "@medusajs/medusa/core-flows"

import { ORDER_BUSINESS_STATUS_MODULE } from "../../../modules/order-business-status"
import type OrderBusinessStatusModuleService from "../../../modules/order-business-status/service"
import { orderPaymentLock } from "../order-payment/lock"
import { onlineCardProviderIds } from "../payment-providers"
import { runOrderEdit } from "../run-order-edit"
import { sharedCaptureOperations } from "../shared-stripe-capture-operations"
import { stripeShareFactsOf } from "../../../modules/stripe-capture/share"
import type { CustomLineOperations, CustomLineOrder } from "./add"

const query = (container: MedusaContainer) => container.resolve(ContainerRegistrationKeys.QUERY)

// `items.detail.quantity` too: without it `items.quantity` has come back empty (the shipping change's note)
const ORDER_FIELDS = [
  "id",
  "status",
  "total",
  "credit_line_total",
  "fulfillments.id",
  "fulfillments.canceled_at",
  "items.id",
  "items.quantity",
  "items.detail.quantity",
  "items.unit_price",
  "items.metadata",
  "items.tax_lines.rate",
]

const loadOrder = async (container: MedusaContainer, orderId: string): Promise<CustomLineOrder | null> => {
  const { data } = await query(container).graph({ entity: "order", filters: { id: orderId }, fields: ORDER_FIELDS })
  const order = data?.[0] as any
  if (!order) return null
  const statuses = container.resolve<OrderBusinessStatusModuleService>(ORDER_BUSINESS_STATUS_MODULE)
  const [business] = await statuses.listOrderBusinessStatusModels({ order_id: orderId })
  return {
    id: order.id,
    status: order.status,
    business_status: (business?.status as CustomLineOrder["business_status"]) ?? null,
    fulfillments: order.fulfillments ?? [],
    total: Number(order.total),
    credit_line_total: Number(order.credit_line_total ?? 0),
    items: ((order.items ?? []) as any[]).filter(Boolean).map((item) => ({
      id: item.id,
      quantity: Number(item.quantity),
      unit_price: Number(item.unit_price),
      metadata: item.metadata ?? null,
      vat_rate: item.tax_lines?.[0]?.rate != null ? Number(item.tax_lines[0].rate) : null,
    })),
  }
}

export const customLineOperations = (container: MedusaContainer): CustomLineOperations => ({
  lock: orderPaymentLock(container),
  loadOrder: (orderId) => loadOrder(container, orderId),
  payment: async (orderId) => {
    const payment = (await sharedCaptureOperations(container).loadPair(orderId))?.shipped.payment
    if (!payment) return null
    return {
      online_card: !!payment.provider_id && onlineCardProviderIds().includes(payment.provider_id),
      amount: payment.amount,
      captured: payment.captured,
      joined: stripeShareFactsOf(payment.data)?.joined === true,
    }
  },
  hasOpenEdit: async (orderId) => {
    const { data } = await query(container).graph({
      entity: "order_change",
      filters: { order_id: orderId, status: ["pending", "requested"] },
      fields: ["id"],
    })
    return !!data?.length
  },
  add: (orderId, line, actor, check) =>
    runOrderEdit(container, { order_id: orderId, actor, description: "Egyedi tétel" }, async () => {
      await check()
      await orderEditAddNewItemWorkflow(container).run({
        input: {
          order_id: orderId,
          items: [{ ...line, is_tax_inclusive: true, requires_shipping: true }],
        } as never,
      })
    }),
})
