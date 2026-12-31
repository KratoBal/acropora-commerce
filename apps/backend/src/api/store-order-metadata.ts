import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { only, withPublicPayments } from "./public-payment"
import { PARENT_ORDER_METADATA_KEY, PICKUP_ORDER_METADATA_KEY } from "../workflows/utils/split-completion"

/**
 * THE CUSTOMER GETS A CLOSED LIST OF ORDER METADATA KEYS (card 31c4bff2). Order metadata is where the shop's own records
 * live, and several of them name the staff member who acted (`acropora_payment_switch.by`, the manual refund's
 * `settled_by`, a point change's `by`). Medusa's order list returns the whole object by default, so a signed-in customer
 * read those names in the answer although no page showed them (measured on the test shop).
 *
 * ADDING A KEY HERE PUBLISHES IT. The storefront reads the two that point at the other half of a mixed cart; a new one
 * belongs here only when a customer page reads it and its value holds nothing about staff.
 */
export const CUSTOMER_ORDER_METADATA_KEYS: readonly string[] = [PICKUP_ORDER_METADATA_KEY, PARENT_ORDER_METADATA_KEY]

const customerOrder = (order: unknown): unknown => {
  if (!order || typeof order !== "object") return order
  const { metadata } = order as { metadata?: unknown }
  return {
    // the order's payments pass their own lists (`public-payment.ts`)
    ...withPublicPayments(order as Record<string, unknown>),
    ...(metadata && typeof metadata === "object" ? { metadata: only(metadata, CUSTOMER_ORDER_METADATA_KEYS) } : {}),
  }
}

const customerWithOrders = (customer: unknown): unknown => {
  const orders = (customer as { orders?: unknown } | null)?.orders
  return Array.isArray(orders) ? { ...(customer as Record<string, unknown>), orders: orders.map(customerOrder) } : customer
}

/**
 * Every answer of the stock routes that can carry an order passes here, whatever fields the request asked for: the order
 * routes, and the customer's own record (`?fields=*orders`).
 */
export const storeOrderMetadata = (_req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  const send = res.json.bind(res)
  res.json = ((body: any) => {
    if (!body || typeof body !== "object") return send(body)
    const { order, orders, customer } = body as { order?: unknown; orders?: unknown; customer?: unknown }
    return send({
      ...body,
      ...(order ? { order: customerOrder(order) } : {}),
      ...(Array.isArray(orders) ? { orders: orders.map(customerOrder) } : {}),
      ...(customer ? { customer: customerWithOrders(customer) } : {}),
    })
  }) as MedusaResponse["json"]
  next()
}
