import { MedusaStoreRequest } from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"

import { ORDER_BUSINESS_STATUS_MODULE } from "../../../../../modules/order-business-status"
import { ORDER_MONEY_FIELDS, orderMoneyOf, type OrderMoney } from "../../../../../workflows/utils/order-money"
import { ORDER_REFUND_FIELDS, orderRefundsOf, type OrderRefundPart } from "../../../../../workflows/utils/order-refunds"
import { guestPaymentKind, type GuestPaymentKind } from "../../../../../workflows/utils/guest-order/lookup"
import { buildProviderRoleMap, orderPaymentRoleOf } from "../../../../../workflows/utils/payment-providers"
import OrderBusinessStatusModuleService from "../../../../../modules/order-business-status/service"
import {
  ORDER_BUSINESS_STATUS_LABELS,
  OrderBusinessStatus,
} from "../../../../../modules/order-business-status/types"

/**
 * THE SIGNED-IN CUSTOMER'S OWN ORDERS, AND NOTHING ELSE.
 *
 * Every read starts from the customer's own orders (`customer_id` from the
 * session, never from the request), and only those ids reach the business
 * status module. Another customer's order is therefore not "forbidden" but
 * absent: 404, the same answer as an order that does not exist, so the
 * route cannot be used to probe which order ids are real.
 *
 * What a customer sees is the status and its history in the shop's words;
 * who moved it (`actor`, `source`) is internal and stays out.
 */

export type StoreOrderBusinessStatus = {
  order_id: string
  status: OrderBusinessStatus
  label: string
  updated_at: string
  /**
   * How the order is paid, by the guest page's rule (`guestPaymentKind`, commerce #891 and #894): the account page words its
   * payment status by it, so a released card hold does not read "fizetés törölve" and cash on delivery does not read "fizetésre
   * vár". `null` when the shop cannot tell; absent from an older shop.
   */
  payment_kind: GuestPaymentKind | null
  /**
   * What a gift card and points paid, left out when nothing. Sent with the LIST only: Medusa's order list drops
   * `credit_lines`, so the account's list cannot know them from the order; a single order carries its lines.
   */
  gift_card?: number
  points_credit?: number
  /** A called-off order: what goes back, by means of payment, and whether it did (`order-refunds.ts`, the guest page's rule). */
  refunds?: OrderRefundPart[]
}

/**
 * The fields the payment facts need: Medusa's status, the stored payment state, the payment provider, the credit lines, what was
 * captured and refunded. No address or name.
 */
const PAYMENT_KIND_FIELDS = [
  ...ORDER_REFUND_FIELDS,
  "payment_collections.status",
  "payment_collections.payment_sessions.provider_id",
  ...ORDER_MONEY_FIELDS.filter((field) => field.startsWith("credit_lines.")),
]

type PaymentFacts = { payment_kind: GuestPaymentKind | null; refunds?: OrderRefundPart[] } & Pick<
  OrderMoney,
  "gift_card" | "points_credit"
>

/** How each of the given own orders is paid, by order id. */
async function paymentFacts(
  req: MedusaStoreRequest,
  orderIds: string[],
  businessStatus: (orderId: string) => string | null,
): Promise<Map<string, PaymentFacts>> {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "order", fields: PAYMENT_KIND_FIELDS, filters: { id: orderIds } })
  const roles = buildProviderRoleMap()
  const orders = ((data ?? []) as any[]).filter(Boolean)
  const refunds = await orderRefundsOf(
    req.scope,
    orders.map((order) => ({ order, business: businessStatus(order.id) })),
  )
  return new Map(
    orders.map((order) => {
      const status = businessStatus(order.id)
      // only the credit sums: no lines or methods are read, so none is priced
      const { gift_card, points_credit } = orderMoneyOf({ credit_lines: order.credit_lines })
      return [
        String(order.id),
        {
          payment_kind: guestPaymentKind(
            {
              metadata: order.metadata ?? null,
              payment_role: orderPaymentRoleOf(order, roles),
              order_status: typeof order.status === "string" ? order.status : null,
            },
            status ? { status } : null,
          ),
          ...(gift_card ? { gift_card } : {}),
          ...(points_credit ? { points_credit } : {}),
          ...(refunds.has(order.id) ? { refunds: refunds.get(order.id) } : {}),
        },
      ]
    }),
  )
}

export type StoreOrderBusinessStatusDetail = StoreOrderBusinessStatus & {
  history: {
    from_status: OrderBusinessStatus | null
    from_label: string | null
    to_status: OrderBusinessStatus
    to_label: string
    created_at: string
  }[]
}

const label = (status: string): string =>
  ORDER_BUSINESS_STATUS_LABELS[status as OrderBusinessStatus] ?? status

const iso = (value: Date | string): string => new Date(value).toISOString()

export function customerIdOf(req: MedusaStoreRequest): string {
  const customerId = req.auth_context?.actor_id
  if (!customerId)
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "A signed-in customer is required",
    )
  return customerId
}

/** The ids of the customer's own orders, optionally narrowed to one. */
export async function ownOrderIds(
  req: MedusaStoreRequest,
  customerId: string,
  orderId?: string,
): Promise<string[]> {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "order",
    fields: ["id"],
    filters: orderId
      ? { customer_id: customerId, id: orderId }
      : { customer_id: customerId },
  })
  return (data as { id: string }[]).map((order) => order.id)
}

function service(req: MedusaStoreRequest): OrderBusinessStatusModuleService {
  return req.scope.resolve<OrderBusinessStatusModuleService>(
    ORDER_BUSINESS_STATUS_MODULE,
  )
}

export async function listStatuses(
  req: MedusaStoreRequest,
  orderIds: string[],
): Promise<StoreOrderBusinessStatus[]> {
  if (orderIds.length === 0) return []
  const statuses = await service(req).listOrderBusinessStatusModels({
    order_id: orderIds,
  })
  const statusOf = new Map(statuses.map((row) => [row.order_id, String(row.status)]))
  const facts = await paymentFacts(req, orderIds, (id) => statusOf.get(id) ?? null)
  return statuses.map((row) => ({
    order_id: row.order_id,
    status: row.status as OrderBusinessStatus,
    label: label(row.status),
    updated_at: iso(row.updated_at),
    payment_kind: null,
    ...facts.get(row.order_id),
  }))
}

/** One own order's status and history; null when it has none yet. */
export async function statusDetail(
  req: MedusaStoreRequest,
  orderId: string,
): Promise<StoreOrderBusinessStatusDetail | null> {
  try {
    const { status, history } =
      await service(req).retrieveOrderBusinessStatusForOrder(orderId)
    const facts = await paymentFacts(req, [orderId], () => String(status.status))
    const refunds = facts.get(orderId)?.refunds
    return {
      order_id: status.order_id,
      status: status.status as OrderBusinessStatus,
      label: label(status.status),
      updated_at: iso(status.updated_at),
      payment_kind: facts.get(orderId)?.payment_kind ?? null,
      ...(refunds ? { refunds } : {}),
      history: history.map((row) => ({
        from_status: (row.from_status as OrderBusinessStatus | null) ?? null,
        from_label: row.from_status ? label(row.from_status) : null,
        to_status: row.to_status as OrderBusinessStatus,
        to_label: label(row.to_status),
        created_at: iso(row.created_at),
      })),
    }
  } catch (error) {
    if (
      error instanceof MedusaError &&
      error.type === MedusaError.Types.NOT_FOUND
    )
      return null
    throw error
  }
}
