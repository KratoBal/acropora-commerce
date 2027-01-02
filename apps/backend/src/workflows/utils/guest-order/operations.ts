import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { ORDER_PROBLEM_REPORT_MODULE } from "../../../modules/order-problem-report"
import type OrderProblemReportModuleService from "../../../modules/order-problem-report/service"
import type { ProblemKind } from "../../../modules/order-problem-report/types"
import { shippingFixedNames, shippingTextKeys } from "../webshop-mail/shipping-name"
import { ORDER_WITHDRAWAL_MODULE } from "../../../modules/order-withdrawal"
import type OrderWithdrawalModuleService from "../../../modules/order-withdrawal/service"
import { ORDER_BUSINESS_STATUS_MODULE } from "../../../modules/order-business-status"
import type OrderBusinessStatusModuleService from "../../../modules/order-business-status/service"
import { ORDER_BUSINESS_STATUS_LABELS, type OrderBusinessStatus } from "../../../modules/order-business-status/types"
import { medusaNumber, orderTotalNumber } from "../medusa-number"
import { buildProviderRoleMap, orderPaymentRoleOf } from "../payment-providers"
import { orderOutstanding, orderPaymentStatus } from "./payment-status"
import { isStorePickupOption } from "../shipping-option-roles"
import { livestockKindsOfOrder } from "../webshop-mail/livestock-kinds"
import { lineTitle } from "../webshop-mail/operations"
import { isCashOnDeliveryFeeLineItem } from "../cod-fee-line-item"
import { PARENT_ORDER_METADATA_KEY, PICKUP_ORDER_METADATA_KEY } from "../split-completion"
import {
  guestProblemReports,
  guestWithdrawals,
  type GuestOrderDeps,
  type GuestOrderSource,
  type GuestOrderStatus,
  type GuestProblemReport,
  type GuestWithdrawal,
  type StoredProblemReport,
  type StoredWithdrawal,
} from "./lookup"
import { ORDER_MONEY_FIELDS, orderMoneyOf } from "../order-money"
import { cancelledBeforeDispatchOf } from "../order-dispatch"
import { ORDER_REFUND_FIELDS, orderRefundsOf } from "../order-refunds"
import { invoiceLinkConfig, requestInvoiceLinks } from "./invoice-link"
import { DEFAULT_VARIANT_FIELDS } from "../default-variant"

/**
 * The Medusa side of the guest order lookup. It asks for the fields the customer-safe view names and
 * for NO address, name or phone field: what is not requested cannot leak by a later edit of the view.
 */
const ORDER_FIELDS = [
  ...ORDER_REFUND_FIELDS,
  "id",
  "display_id",
  "email",
  "created_at",
  "total",
  "currency_code",
  "status",
  "metadata",
  "payment_collections.status",
  "payment_collections.amount",
  "payment_collections.captured_amount",
  "payment_collections.refunded_amount",
  "payment_collections.payments.provider_id",
  "payment_collections.payments.canceled_at",
  "payment_collections.payment_sessions.provider_id",
  "items.id",
  "items.title",
  "items.product_title",
  "items.variant_title",
  ...DEFAULT_VARIANT_FIELDS,
  "items.quantity",
  "items.total",
  "items.metadata",
  "shipping_methods.id",
  "shipping_methods.name",
  "shipping_methods.shipping_option_id",
  "shipping_methods.data",
  "shipping_methods.total",
  ...ORDER_MONEY_FIELDS,
]

/** The customer waits for the order page, not for the invoice: a slow OS leaves the button as it was. */
const INVOICE_CHECK_TIMEOUT_MS = 2500

const label = (status: string): string => ORDER_BUSINESS_STATUS_LABELS[status as OrderBusinessStatus] ?? status

const sourceOf = (order: any): GuestOrderSource => {
  const method = (order.shipping_methods ?? []).filter(Boolean).at(-1)
  const collections = (order.payment_collections ?? []).filter(Boolean).map((collection: any) => ({
    status: typeof collection.status === "string" ? collection.status : null,
    amount: collection.amount == null ? null : Number(collection.amount),
    captured_amount: collection.captured_amount == null ? null : Number(collection.captured_amount),
    refunded_amount: collection.refunded_amount == null ? null : Number(collection.refunded_amount),
  }))
  const paymentStatus = orderPaymentStatus(collections)
  const money = orderMoneyOf(order)
  return {
    id: order.id,
    display_id: order.display_id,
    email: order.email ?? null,
    created_at: order.created_at ?? null,
    total: orderTotalNumber(order.total, `The total of order ${order.id}`),
    currency_code: String(order.currency_code ?? "huf"),
    // computed, not read: query.graph has no order payment status (payment-status.ts)
    payment_status: paymentStatus,
    // after an advance (2b): what is still to pay, for the page's balance line
    outstanding: orderOutstanding(orderTotalNumber(order.total, `The total of order ${order.id}`), collections, paymentStatus),
    payment_role: orderPaymentRoleOf(order, buildProviderRoleMap()),
    order_status: typeof order.status === "string" ? order.status : null,
    items: (order.items ?? []).filter(Boolean).map((item: any, index: number) => ({
      id: String(item.id),
      title: lineTitle(item),
      ...(isCashOnDeliveryFeeLineItem(item) ? { cod_fee: true as const } : {}),
      quantity: medusaNumber(item.quantity, `The quantity of item ${item.id}`),
      ...money.items[index],
    })),
    shipping_method: method
      ? {
          name: String(method.name ?? ""),
          data: method.data ?? null,
          store_pickup: isStorePickupOption(method.shipping_option_id),
          ...(shippingTextKeys()[String(method.shipping_option_id)]
            ? { text_key: shippingTextKeys()[String(method.shipping_option_id)] }
            : {}),
          ...(shippingFixedNames()[String(method.shipping_option_id)]
            ? { fixed_name: shippingFixedNames()[String(method.shipping_option_id)] }
            : {}),
          // every method's price together, so that the page's lines add up to the total
          amount: money.shipping.reduce((sum, row) => sum + row.amount, 0),
          ...(money.shipping.some((row) => row.original_amount !== undefined)
            ? { original_amount: money.shipping.reduce((sum, row) => sum + (row.original_amount ?? row.amount), 0) }
            : {}),
        }
      : null,
    ...(money.discount ? { discount: money.discount } : {}),
    ...(money.gift_card ? { gift_card: money.gift_card } : {}),
    ...(money.points_credit ? { points_credit: money.points_credit } : {}),
    ...(money.refunded ? { refunded: money.refunded } : {}),
    metadata: order.metadata ?? null,
    refund_facts: {
      id: order.id,
      status: order.status,
      metadata: order.metadata,
      credit_lines: order.credit_lines,
      payment_collections: order.payment_collections,
    },
  }
}

/**
 * The problem reports filed for one order, as the module stores them. Only what the customer view names is read out: the
 * text, the phone and the photos stay in the module. Throws when the module cannot be read.
 */
const readStoredProblemReports = async (container: MedusaContainer, orderId: string): Promise<StoredProblemReport[]> => {
  const service = container.resolve<OrderProblemReportModuleService>(ORDER_PROBLEM_REPORT_MODULE)
  const rows = await service.listOrderProblemReports({ order_id: orderId }, { order: { created_at: "ASC" } })
  return rows.map((row) => ({
    id: String(row.id),
    kind: row.kind as ProblemKind,
    created_at: row.created_at as Date | string,
    status: String(row.status),
  }))
}

/**
 * The customer view of one order's problem reports, for the report route to answer with: the page then shows the
 * list from the answer itself and does not spend a guest lookup (which is rate limited) to refresh it. `null` when the
 * list cannot be read: the answer then leaves the field out and the page keeps the list it has.
 */
export const guestProblemReportsOf = async (
  container: MedusaContainer,
  orderId: string,
): Promise<GuestProblemReport[] | null> => {
  try {
    return guestProblemReports(await readStoredProblemReports(container, orderId))
  } catch (error) {
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER) as { warn(message: string): void }
    logger.warn(`order ${orderId}: the problem reports could not be read (${(error as Error)?.name ?? "error"})`)
    return null
  }
}

/**
 * The withdrawal declarations made for one order, as the module stores them. Only what the customer view names is read
 * out: the name typed into the declaration stays in the module. Throws when the module cannot be read.
 */
const readStoredWithdrawals = async (container: MedusaContainer, orderId: string): Promise<StoredWithdrawal[]> => {
  const service = container.resolve<OrderWithdrawalModuleService>(ORDER_WITHDRAWAL_MODULE)
  const rows = await service.listOrderWithdrawals({ order_id: orderId }, { order: { created_at: "ASC" } })
  return rows.map((row) => ({
    id: String(row.id),
    created_at: row.created_at as Date | string,
    item_ids: Array.isArray(row.item_ids) ? (row.item_ids as string[]) : [],
  }))
}

/**
 * The customer view of one order's withdrawal declarations, for the declaration route to answer with: the page then
 * shows the list from the answer itself and does not spend a guest lookup (which is rate limited). `null` when the list
 * cannot be read: the answer then leaves the field out and the page keeps the list it has.
 */
export const guestWithdrawalsOf = async (
  container: MedusaContainer,
  orderId: string,
): Promise<GuestWithdrawal[] | null> => {
  try {
    return guestWithdrawals(await readStoredWithdrawals(container, orderId))
  } catch (error) {
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER) as { warn(message: string): void }
    logger.warn(`order ${orderId}: the withdrawals could not be read (${(error as Error)?.name ?? "error"})`)
    return null
  }
}

/**
 * Whether the order holds a live animal: some product of it has a livestock kind in the shipping attributes (the OS
 * writes it from the product's root category; the shop never derives it from a name). The same source the order
 * confirmation's acclimatisation section reads. The read never throws: a failure answers false and the reader logs it.
 *
 * THE FALSE ON A FAILED READ IS DELIBERATE, and it is the one place where the shop decides for the page: the reader
 * answers an empty list for a failure, so a failure and "no live animal" cannot be told apart here, and the page then
 * offers the button. That is the smaller harm: the declaration is read by the shop's team, so a button wrongly shown on
 * a live animal order costs a conversation, while a button withheld from an ordinary order would take away a right the
 * customer has whatever the delivery. Change the reader to tell the two apart before changing this.
 */
export const liveAnimalOfOrder = async (container: MedusaContainer, orderId: string): Promise<boolean> =>
  (await livestockKindsOfOrder(container, orderId)).length > 0

export const guestOrderOperations = (container: MedusaContainer): GuestOrderDeps => {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const load = async (filters: Record<string, unknown>): Promise<GuestOrderSource[]> => {
    const { data } = await query.graph({
      entity: "order",
      filters,
      fields: ORDER_FIELDS,
    })
    return ((data ?? []) as any[]).filter(Boolean).map(sourceOf)
  }
  return {
    findByDisplayId: async (displayId) => (await load({ display_id: displayId }))[0] ?? null,
    siblingsOf: async (orderId) => {
      const ids = new Set<string>()
      const { data: own } = await query.graph({
        entity: "order_cart",
        filters: { order_id: orderId },
        fields: ["cart_id"],
      })
      const cartId = (own?.[0] as { cart_id?: string } | undefined)?.cart_id
      if (cartId) {
        const { data: links } = await query.graph({
          entity: "order_cart",
          filters: { cart_id: cartId },
          fields: ["order_id"],
        })
        for (const link of (links ?? []) as { order_id?: string }[]) if (link.order_id) ids.add(link.order_id)
      }
      /*
        THE OTHER HALF OF A SPLIT IS NOT A CART-MATE (card d31a66a3, slice 0 measured on the test shop, orders #160 and #161): the live
        animal order is placed from its OWN pickup cart, so the two orders share no `order_cart` cart and the cart lookup above finds
        nothing. The split writes the two orders' ids on each other's metadata (`linkOrders`: the same link the OS reads for its
        "related order"), so this is the link that joins them. A lookup of either order then answers with both, as the page's two-order
        notice and the confirmation page already assume.
      */
      const { data: self } = await query.graph({
        entity: "order",
        filters: { id: orderId },
        fields: ["id", "metadata"],
      })
      const metadata = ((self?.[0] as { metadata?: Record<string, unknown> | null } | undefined)?.metadata ?? {}) as Record<
        string,
        unknown
      >
      for (const key of [PICKUP_ORDER_METADATA_KEY, PARENT_ORDER_METADATA_KEY]) {
        const linked = metadata[key]
        if (typeof linked === "string" && linked) ids.add(linked)
      }
      ids.delete(orderId)
      return ids.size ? load({ id: [...ids] }) : []
    },
    problemReportsOf: async (orderId) => {
      try {
        return await readStoredProblemReports(container, orderId)
      } catch (error) {
        // the list of reports is an extra: when it cannot be read the order itself is still shown (the
        // customer must not lose the lookup over it). The log names the order and the error kind, nothing else.
        const logger = container.resolve(ContainerRegistrationKeys.LOGGER) as { warn(message: string): void }
        logger.warn(`guest order ${orderId}: the problem reports could not be read (${(error as Error)?.name ?? "error"})`)
        return []
      }
    },
    withdrawalsOf: async (orderId) => {
      try {
        return await readStoredWithdrawals(container, orderId)
      } catch (error) {
        // like the reports: the list is an extra, and the order is still shown when it cannot be read
        const logger = container.resolve(ContainerRegistrationKeys.LOGGER) as { warn(message: string): void }
        logger.warn(`guest order ${orderId}: the withdrawals could not be read (${(error as Error)?.name ?? "error"})`)
        return []
      }
    },
    liveAnimalOf: (orderId) => liveAnimalOfOrder(container, orderId),
    cancelledBeforeDispatchOf: (orderId) => cancelledBeforeDispatchOf(container, orderId),
    invoiceAvailableOf: async (orderId) => {
      // the links that come with the answer are dropped: a link is single use, and the button asks for its own
      const outcome = await requestInvoiceLinks(orderId, invoiceLinkConfig(), { timeoutMs: INVOICE_CHECK_TIMEOUT_MS })
      return outcome.kind === "ok" ? outcome.documents.length > 0 : undefined
    },
    refundsOf: async (source, business) =>
      source.refund_facts
        ? (await orderRefundsOf(container, [{ order: source.refund_facts, business }])).get(source.id)
        : undefined,
    statusOf: async (orderId): Promise<GuestOrderStatus | null> => {
      const service = container.resolve<OrderBusinessStatusModuleService>(ORDER_BUSINESS_STATUS_MODULE)
      try {
        const { status, history } = await service.retrieveOrderBusinessStatusForOrder(orderId)
        return {
          status: String(status.status),
          label: label(status.status),
          updated_at: new Date(status.updated_at).toISOString(),
          history: history.map((row: any) => ({
            to_label: label(row.to_status),
            created_at: new Date(row.created_at).toISOString(),
          })),
        }
      } catch (error) {
        // an order without a status yet is not an error here (the customer view does the same)
        if (error instanceof MedusaError && error.type === MedusaError.Types.NOT_FOUND) return null
        throw error
      }
    },
  }
}
