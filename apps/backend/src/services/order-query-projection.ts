import {
  ORDER_BUSINESS_STATUS_LABELS,
  OrderBusinessStatus,
} from "../modules/order-business-status/types"
import {
  PARENT_ORDER_METADATA_KEY,
  PICKUP_ORDER_METADATA_KEY,
} from "../workflows/utils/split-completion"
import { holdExpiresAt, type OrderPaymentFacts } from "../workflows/utils/order-payment/state"
import { amountOf, giftCardCredits, type CreditLineRow } from "../workflows/utils/gift-card-credit"
import { loyaltyCredits } from "../workflows/utils/loyalty/loyalty-credit"
import { isCalledOff } from "../workflows/utils/called-off"
import { transferRefundStateOf } from "../workflows/utils/transfer-refund-mark"

type QueryAddress = {
  first_name?: string | null
  last_name?: string | null
  phone?: string | null
} | null

type QueryPickupPoint = { id?: string; name?: string; type?: string } | null | undefined

type QueryOrder = {
  id: string
  customer_id: string | null
  display_id: number
  created_at: Date
  total: number
  email: string
  /** Medusa's own order state (`canceled`, ...). */
  status?: string | null
  currency_code?: string
  metadata?: Record<string, unknown> | null
  shipping_address?: QueryAddress
  billing_address?: QueryAddress
  shipping_methods?: {
    name: string
    shipping_option_id?: string | null
    data?: {
      foxpost_pickup_point?: QueryPickupPoint
      gls_pickup_point?: QueryPickupPoint
    } | null
  }[]
  payment_collections?: {
    status?: string
    amount?: number
    captured_amount?: number
    refunded_amount?: number
    payments?: QueryPayment[]
    payment_sessions?: { provider_id: string; status?: string | null }[]
  }[]
  credit_lines?: (CreditLineRow | null)[] | null
}

type QueryPayment = {
  provider_id: string
  amount?: number
  created_at?: Date | string | null
  canceled_at?: Date | string | null
  captured_at?: Date | string | null
  captures?: { amount: number }[]
  refunds?: { amount?: unknown; note?: string | null }[]
}

type QueryStatus = {
  order_id: string
  status: OrderBusinessStatus
}

type QueryStatusHistory = {
  order_id: string
  to_status: OrderBusinessStatus
  created_at: Date
}

export type OrderQueryRow = {
  id: string
  display_id: number
  created_at: Date
  total: number
  email: string
  business_status: {
    code: OrderBusinessStatus | null
    label: string | null
    changed_at: Date | null
  }
  shipping_method: string | null
  /**
   * The id of the shipping option behind `shipping_method`. The name is a snapshot an admin can rename, the id is not; the
   * OS decides "store pickup" on it (acropora-os #2637). Null when the order has no shipping method.
   */
  shipping_option_id: string | null
  payment_method: string | null
  invoice_status: null
  /** The OS list (acropora-os "Rendelések"): who, where to, how it is paid, and its pair. */
  currency_code: string | null
  customer_name: string | null
  phone: string | null
  /**
   * `type`: a GLS point's kind as stored (`parcel-shop`, `parcel-locker`), so
   * the OS list can say GLS ParcelShop or GLS automata; null for Foxpost.
   */
  pickup_point: { id: string | null; name: string; type: string | null } | null
  payment: {
    provider_id: string | null
    status: string | null
    amount: number | null
    captured_amount: number | null
    refunded_amount: number | null
    /**
     * When the live card hold runs out (ISO), null without one: released,
     * captured, or not a card. The OS's "a zárolás 2 nap múlva lejár" reads it.
     */
    hold_expires_at: string | null
  } | null
  /**
   * What a gift card and loyalty points paid of the order, left out when nothing: `total` is what is left after them, so the OS
   * reads a 0 total with these as paid (card 50df4bfe).
   */
  gift_card_total?: number
  loyalty_total?: number
  /** `canceled` for an order cancelled in Medusa, left out otherwise: its business status need not say so. */
  status?: "canceled"
  /**
   * A called-off order (canceled, or closed as unsuccessful) whose bank transfer had come in (cards 3aa69811, 33b57a00): `due`
   * until a person records that they sent it back, `sent` afterwards; left out on every other order. The same rule as the record
   * itself (`transfer-refund-mark.ts`).
   */
  transfer_refund?: "due" | "sent"
  /** With `transfer_refund`: what is owed back, or what the record says was sent. A canceled order's `total` reads 0. */
  transfer_refund_amount?: number
  /** A mixed cart's other order: the pickup order of a shipped one, or the shipped parent. */
  related_order: { id: string; role: "pickup" | "parent" } | null
  customer_signals: {
    is_new_customer: boolean
    unsuccessful_closed_order_count: number
    has_other_open_order: boolean
    purchased_without_registration: boolean
  }
}

const creditTotalsOf = (order: QueryOrder): Pick<OrderQueryRow, "gift_card_total" | "loyalty_total"> => {
  const sumOf = (lines: CreditLineRow[]) => Math.round(lines.reduce((sum, line) => sum + amountOf(line.amount), 0))
  const giftCard = sumOf(giftCardCredits(order.credit_lines))
  const loyalty = sumOf(loyaltyCredits(order.credit_lines))
  return {
    ...(giftCard > 0 ? { gift_card_total: giftCard } : {}),
    ...(loyalty > 0 ? { loyalty_total: loyalty } : {}),
  }
}

/**
 * The name in Hungarian order: family name first. The storefront's
 * `last_name` is the family name (labelled "Vezetéknév", `family-name`), so it
 * leads; the OS order page and the invoice use the same order.
 */
const nameOf = (address: QueryAddress | undefined): string | null => {
  const name = [address?.last_name, address?.first_name]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ")
  return name || null
}

const pickupPointOf = (order: QueryOrder) => {
  const data = order.shipping_methods?.[0]?.data
  const fox = data?.foxpost_pickup_point
  const point = fox ?? data?.gls_pickup_point
  if (!point?.name) return null
  return {
    id: point.id ?? null,
    name: point.name,
    type: !fox && typeof point.type === "string" ? point.type : null,
  }
}

/**
 * WHICH PROVIDER PAYS THE ORDER. Cash on delivery and bank transfer authorize
 * as `pending_authorization`, and Medusa then records NO payment: the order
 * has only its session (measured on stage, 2026-10-06: ten COD orders, zero
 * payment rows). So the recorded payment first, then the live session; a
 * canceled or failed session is not how the order is paid.
 */
export const providerIdOf = (
  collection: NonNullable<QueryOrder["payment_collections"]>[number] | undefined
): string | null => {
  if (!collection) return null
  const recorded = collection.payments?.[0]?.provider_id
  if (recorded) return recorded
  const live = (collection.payment_sessions ?? []).find(
    (session) => session && session.status !== "canceled" && session.status !== "error"
  )
  return live?.provider_id ?? null
}

/**
 * THE ORDER'S PAYMENT COLLECTION FOR THE LIST: the first one that is not canceled. An order switched to bank transfer keeps its
 * canceled card or cash-on-delivery collection first (card d31a66a3). A canceled order has every collection canceled: then the
 * one money came in on (card 75f31f5b: a switched order read as cash on delivery although the transfer had arrived), else the
 * first (a released card hold).
 */
const primaryCollectionOf = (order: QueryOrder) => {
  const collections = order.payment_collections ?? []
  return (
    collections.find((c) => c?.status !== "canceled") ??
    collections.find((c) => Number(c?.captured_amount ?? 0) > 0) ??
    collections[0]
  )
}

const paymentOf = (order: QueryOrder): OrderQueryRow["payment"] => {
  const collection = primaryCollectionOf(order)
  if (!collection) return null
  return {
    provider_id: providerIdOf(collection),
    status: collection.status ?? null,
    amount: collection.amount ?? null,
    captured_amount: collection.captured_amount ?? null,
    refunded_amount: collection.refunded_amount ?? null,
    hold_expires_at: holdExpiresAt({ metadata: order.metadata, payments: paymentFactsOf(order) }),
  }
}

const transferRefundOf = (
  order: QueryOrder,
  business: OrderBusinessStatus | null
): Pick<OrderQueryRow, "transfer_refund" | "transfer_refund_amount"> => {
  if (!isCalledOff(order, business)) return {}
  const { record, amount } = transferRefundStateOf(order, business)
  if (record) return { transfer_refund: "sent", transfer_refund_amount: amount }
  return amount > 0 ? { transfer_refund: "due", transfer_refund_amount: amount } : {}
}

/** Every payment of every collection, as the payment state reads them. */
const paymentFactsOf = (order: QueryOrder): OrderPaymentFacts[] =>
  (order.payment_collections ?? []).flatMap((collection) =>
    (collection.payments ?? []).map((payment, index) => ({
      id: String(index),
      provider_id: payment.provider_id ?? null,
      amount: payment.amount ?? 0,
      created_at: payment.created_at ?? null,
      canceled_at: payment.canceled_at ?? null,
      captured_at: payment.captured_at ?? null,
      captured: (payment.captures ?? []).reduce((sum, capture) => sum + capture.amount, 0),
    }))
  )

// the keys `linkOrders` writes on the two orders of a mixed cart
const relatedOrderOf = (order: QueryOrder): OrderQueryRow["related_order"] => {
  const pickup = order.metadata?.[PICKUP_ORDER_METADATA_KEY]
  if (typeof pickup === "string" && pickup) return { id: pickup, role: "pickup" }
  const parent = order.metadata?.[PARENT_ORDER_METADATA_KEY]
  if (typeof parent === "string" && parent) return { id: parent, role: "parent" }
  return null
}

const isOpen = (status: OrderBusinessStatus | undefined) =>
  status !== "closed" && status !== "closed_unsuccessfully"

/**
 * Joins page rows to three already-batched datasets. No database access is
 * permitted here: that keeps the per-page query budget observable in the
 * loader and prevents a future row-level lookup from slipping in.
 */
export const projectOrderQueryRows = ({
  pageOrders,
  customerOrders,
  statuses,
  history,
}: {
  pageOrders: QueryOrder[]
  customerOrders: QueryOrder[]
  statuses: QueryStatus[]
  history: QueryStatusHistory[]
}): OrderQueryRow[] => {
  const statusByOrderId = new Map(
    statuses.map((status) => [status.order_id, status.status]),
  )
  const latestHistoryByOrderId = new Map<string, QueryStatusHistory>()

  for (const event of history) {
    const latest = latestHistoryByOrderId.get(event.order_id)

    if (!latest || latest.created_at < event.created_at) {
      latestHistoryByOrderId.set(event.order_id, event)
    }
  }

  const ordersByCustomerId = new Map<string, QueryOrder[]>()

  for (const order of customerOrders) {
    if (!order.customer_id) {
      continue
    }

    const customerOrders = ordersByCustomerId.get(order.customer_id) ?? []
    customerOrders.push(order)
    ordersByCustomerId.set(order.customer_id, customerOrders)
  }

  return pageOrders.map((order) => {
    const status = statusByOrderId.get(order.id)
    const latestHistory = latestHistoryByOrderId.get(order.id)
    const customerOrders = order.customer_id
      ? ordersByCustomerId.get(order.customer_id) ?? []
      : []
    const otherOrders = customerOrders.filter(
      (customerOrder) => customerOrder.id !== order.id,
    )

    return {
      id: order.id,
      display_id: order.display_id,
      created_at: order.created_at,
      total: order.total,
      email: order.email,
      business_status: {
        code: status ?? null,
        label: status ? ORDER_BUSINESS_STATUS_LABELS[status] : null,
        changed_at: latestHistory?.created_at ?? null,
      },
      shipping_method: order.shipping_methods?.[0]?.name ?? null,
      shipping_option_id: order.shipping_methods?.[0]?.shipping_option_id ?? null,
      payment_method: providerIdOf(primaryCollectionOf(order)),
      invoice_status: null,
      currency_code: order.currency_code ?? null,
      customer_name: nameOf(order.shipping_address) ?? nameOf(order.billing_address),
      phone:
        order.shipping_address?.phone?.trim() ||
        order.billing_address?.phone?.trim() ||
        null,
      pickup_point: pickupPointOf(order),
      payment: paymentOf(order),
      ...creditTotalsOf(order),
      ...(order.status === "canceled" ? { status: "canceled" as const } : {}),
      ...transferRefundOf(order, status ?? null),
      related_order: relatedOrderOf(order),
      customer_signals: {
        is_new_customer: !!order.customer_id && customerOrders.length === 1,
        unsuccessful_closed_order_count: otherOrders.filter(
          (otherOrder) =>
            statusByOrderId.get(otherOrder.id) === "closed_unsuccessfully",
        ).length,
        // cancelled in Medusa is not open, whatever its business status says (a cancellation there does not move it)
        has_other_open_order: otherOrders.some(
          (otherOrder) => otherOrder.status !== "canceled" && isOpen(statusByOrderId.get(otherOrder.id)),
        ),
        purchased_without_registration: !order.customer_id,
      },
    }
  })
}
