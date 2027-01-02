import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { isSharedCardPayment, stripeShareFactsOf } from "../../../modules/stripe-capture/share"
import { closedUnsuccessfullyOf } from "../closed-unsuccessfully"
import { SPLIT_LOCK_KEY } from "../split-completion"
import { cartOfOrder, completeSplitForCart } from "../complete-split-for-cart"
import type { PaymentRole } from "../payment-eligibility"
import { buildProviderRoleMap, orderPaymentRoleOf } from "../payment-providers"
import { isCashOnDeliveryFeeLineItem } from "../cod-fee-line-item"
import { CUSTOMER_TEXT_CATALOG } from "../../../modules/customer-texts/catalog.generated"
import { cartHasGiftCardPurchase, cartHasGoods, isGiftCardPurchaseLine } from "../gift-card-purchase"
import { orderLocaleOf } from "../order-locale"
import { isStorePickupOption } from "../shipping-option-roles"
import { sameName } from "../same-name"
import { webshopMailEnglish, webshopMailRenderer } from "./os-mail-render"
import { englishShippingName } from "./shipping-name"
import { medusaNumber, orderTotalNumber } from "../medusa-number"
import { ORDER_MONEY_FIELDS, orderMoneyOf } from "../order-money"
import { calledOffMoneyParts, ORDER_REFUND_FIELDS, orderRefundsOf, type RefundOrder } from "../order-refunds"
import { computePickupState, pickupStateOperations } from "../pickup-state"
import type { LoadedOrder, LoadedPayment, OrderMailDeps, RefundMailDeps } from "./prepare"
import { categoryChains, type ShippedDeps, type ShippedOrder } from "./shipped"
import type { OrderSplitMailDeps } from "./order-split-mail"
import type { PaymentDelayedDeps } from "./payment-delayed-mail"
import type { PaymentLinkMailDeps } from "./payment-link-mail"
import type { StatusMailDeps } from "./status-mail"
import { buyerCompanyOfOrder } from "./buyer-company"
import { livestockKindsOfOrder } from "./livestock-kinds"
import { collectedMailKept } from "./send"
import { webshopMailCollects } from "../webshop-mail-config"
import { PRODUCT_KNOWLEDGE_MODULE } from "../../../modules/product-knowledge"
import type ProductKnowledgeModuleService from "../../../modules/product-knowledge/service"
import { DEFAULT_VARIANT_FIELDS, isOnlyDefaultVariant } from "../default-variant"

/**
 * AN MPL ORDER'S POINT FOR THE "FELADTUK" MAIL (card 0588e52b): its name, its address, and its kind in the customer's words, from the
 * Posta's type the fulfillment stored (PM post office, PP Postapont, CS parcel locker), or from its kind when the type is missing.
 */
const MPL_POINT_KINDS: Record<string, string> = { PM: "Posta", PP: "MPL Postapont", CS: "MPL csomagautomata" }
export const mplPointOf = (data: unknown): { name: string; address: string; type: string | null } | null => {
  if (!data || typeof data !== "object") return null
  const p = data as Record<string, unknown>
  if (typeof p.name !== "string" || !p.name) return null
  const type =
    (typeof p.service_point_type === "string" ? MPL_POINT_KINDS[p.service_point_type] : undefined) ??
    (p.kind === "locker" ? "MPL csomagautomata" : p.kind === "postapont" ? "MPL Postapont" : null)
  return { name: p.name, address: typeof p.address === "string" ? p.address : "", type }
}

/** On a mixed cart's shipped order: its confirmation went without the pickup order (card 9bd4da02). */
export const CONFIRMED_WITHOUT_PICKUP_KEY = "acropora_confirmation_without_pickup"

/** Whether the buyer collects the order in the shop: it has a delivery, and every one of them is the store pickup. */
const collectedInShop = (methods: ({ shipping_option_id?: unknown } | null)[] | null | undefined): boolean => {
  const chosen = (methods ?? []).filter(Boolean)
  return chosen.length > 0 && chosen.every((method) => isStorePickupOption(method!.shipping_option_id))
}

const ORDER_FIELDS = [
  "id",
  "status",
  "display_id",
  "email",
  // the language of the order (`storefront_locale`): an English mail names a gift card line in English
  "metadata",
  "total",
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
  // which delivery was chosen, by id: a store pickup order has no parcel (`collectedInShop`)
  "shipping_methods.shipping_option_id",
  "shipping_methods.total",
  ...ORDER_MONEY_FIELDS,
  "payment_collections.status",
  "payment_collections.payments.provider_id",
  "payment_collections.payments.canceled_at",
  "payment_collections.payment_sessions.provider_id",
]

/** The order's mail goes out in English: the OS renders it, English is on, and the customer ordered in English. */
const englishMail = (metadata: unknown): boolean =>
  webshopMailRenderer(process.env) === "os" &&
  webshopMailEnglish(process.env) &&
  orderLocaleOf(metadata as Parameters<typeof orderLocaleOf>[0]) === "en"

/** "Termék (változat)", the variant only when it says something the product does not. */
export const lineTitle = (item: any): string => {
  const product = String(item?.product_title || item?.title || "").trim()
  const variant = String(item?.variant_title ?? "").trim()
  if (!variant || sameName(variant, product) || /^default/i.test(variant) || isOnlyDefaultVariant(item?.variant)) return product
  return `${product} (${variant})`
}

const roleOf = (order: any, roles: Map<string, PaymentRole>): PaymentRole | null => orderPaymentRoleOf(order, roles)

const sumOf = (amounts: number[]) => amounts.reduce((sum, amount) => sum + amount, 0)

/**
 * `cancelledFromRows`: a cancelled order's total from its own rows. Medusa brings it to zero, and "Sikertelenül lezárt" cancels
 * BEFORE its mail is written, so the mail said "Végösszeg: 0 Ft" under rows that say otherwise (card 73146abe; the order's page
 * does the same, `lemondott-rendeles.ts`). Only for the status mails: the payment link's page has to see what is really to pay.
 */
export const orderMailOperations = (container: MedusaContainer, cancelledFromRows = false): OrderMailDeps => ({
  cartOf: (orderId) => cartOfOrder(container, orderId),
  completeSplit: (cartId) => completeSplitForCart(container, cartId),
  orderOfCart: async (cartId) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({ entity: "order_cart", filters: { cart_id: cartId }, fields: ["order_id"] })
    return (data?.[0] as { order_id?: string } | undefined)?.order_id ?? null
  },
  markWithoutPickup: async (orderId) => {
    await container.resolve(Modules.ORDER).updateOrders([{ id: orderId, metadata: { [CONFIRMED_WITHOUT_PICKUP_KEY]: true } }])
  },
  // the split completion's own key and wait (`split-completion-operations.ts`)
  withSplitLock: (cartId, job) => container.resolve(Modules.LOCKING).execute(SPLIT_LOCK_KEY(cartId), job, { timeout: 60 }),
  shippedOrderOf: async (orderId) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({ entity: "order", filters: { id: orderId }, fields: ["canceled_at", "metadata"] })
    const order = data?.[0] as { canceled_at?: unknown; metadata?: Record<string, unknown> | null } | undefined
    return {
      without_pickup: order?.metadata?.[CONFIRMED_WITHOUT_PICKUP_KEY] === true,
      called_off: !!order?.canceled_at || (await closedUnsuccessfullyOf(container, [orderId])).has(orderId),
    }
  },
  sharedHoldOf: async (orderId) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "order",
      filters: { id: orderId },
      fields: ["payment_collections.payments.data", "payment_collections.payments.canceled_at"],
    })
    type Payment = { data?: unknown; canceled_at?: unknown } | null
    const order = data?.[0] as { payment_collections?: ({ payments?: Payment[] | null } | null)[] | null } | undefined
    const facts = (order?.payment_collections ?? [])
      .flatMap((collection) => collection?.payments ?? [])
      .flatMap((payment) => (payment && !payment.canceled_at ? [stripeShareFactsOf(payment.data)] : []))
      .find((share) => isSharedCardPayment(share))
    return facts ? { total: Number(facts.total), own: Number(facts.own) } : null
  },
  livestockKinds: (orderId) => livestockKindsOfOrder(container, orderId),
  buyerCompany: (orderId) => buyerCompanyOfOrder(container, orderId),
  loadOrder: async (orderId): Promise<LoadedOrder | null> => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({ entity: "order", filters: { id: orderId }, fields: ORDER_FIELDS })
    const order = data?.[0] as any
    if (!order) return null
    const money = orderMoneyOf(order)
    // a bought gift card's line and the delivery method are named by the shop, in Hungarian; an English mail names them in English
    const english = englishMail(order.metadata)
    const items = (order.items ?? []).filter(Boolean).map((item: any, index: number) => ({
      title: !english
        ? lineTitle(item)
        : isGiftCardPurchaseLine(item)
          ? "Gift card"
          : isCashOnDeliveryFeeLineItem(item)
            ? (CUSTOMER_TEXT_CATALOG.find((text) => text.key === "cartPage.codFee")?.en ?? lineTitle(item))
            : lineTitle(item),
      quantity: medusaNumber(item.quantity, `The quantity of item ${item.id}`),
      ...money.items[index],
    }))
    const shipping = (order.shipping_methods ?? []).filter(Boolean).map((method: any, index: number) => ({
      name: english ? englishShippingName(method) : String(method.name ?? ""),
      ...money.shipping[index],
    }))
    return {
      id: order.id,
      display_id: order.display_id,
      email: order.email ?? null,
      total:
        cancelledFromRows && order.status === "canceled"
          ? Math.max(
              0,
              sumOf(money.items.map((row) => row.total)) +
                sumOf(money.shipping.map((row) => row.amount)) -
                (money.gift_card ?? 0) -
                (money.points_credit ?? 0)
            )
          : orderTotalNumber(order.total, `The total of order ${order.id}`),
      items,
      shipping,
      ...(money.discount ? { discount: money.discount } : {}),
      ...(money.gift_card ? { gift_card: money.gift_card } : {}),
      ...(money.points_credit ? { points_credit: money.points_credit } : {}),
      // a canceled order's total may be counted from its rows: nothing is taken off it as given back
      ...(money.refunded && order.status !== "canceled" ? { refunded: money.refunded } : {}),
      // gift cards only (card 125456f5): they go by e-mail, and the confirmation says nothing about a parcel
      ...(cartHasGiftCardPurchase(order.items) && !cartHasGoods(order.items) ? { digital: true as const } : {}),
      ...(collectedInShop(order.shipping_methods) ? { store_pickup: true as const } : {}),
      payment: roleOf(order, buildProviderRoleMap()),
    }
  },
})

export const refundMailOperations = (container: MedusaContainer): RefundMailDeps => ({
  loadPayment: async (paymentId): Promise<LoadedPayment | null> => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data: payments } = await query.graph({
      entity: "payment",
      filters: { id: paymentId },
      fields: [
        "id",
        "provider_id",
        "data",
        "payment_collection_id",
        "payment_session.data",
        "refunds.id",
        "refunds.amount",
        "refunds.created_at",
        "captured_at",
        "captures.id",
        "captures.amount",
        "captures.created_at",
      ],
    })
    const payment = payments?.[0] as any
    if (!payment) return null

    // The order is reached over the order <-> payment collection link.
    const { data: collections } = await query.graph({
      entity: "payment_collection",
      filters: { id: payment.payment_collection_id },
      fields: [
        "id",
        "order.id",
        "order.display_id",
        "order.email",
        "order.items.id",
        "order.items.metadata",
        "order.shipping_methods.shipping_option_id",
      ],
    })
    const order = (collections?.[0] as any)?.order

    return {
      id: payment.id,
      provider_id: payment.provider_id ?? null,
      refunds: (payment.refunds ?? []).filter(Boolean).map((refund: any) => ({
        id: refund.id,
        amount: medusaNumber(refund.amount, `The amount of refund ${refund.id}`),
        created_at: refund.created_at ?? null,
      })),
      captures: (payment.captures ?? []).filter(Boolean).map((capture: any) => ({
        id: capture.id,
        amount: medusaNumber(capture.amount, `The amount of capture ${capture.id}`),
        created_at: capture.created_at ?? null,
      })),
      captured_at: payment.captured_at ?? null,
      session_data: payment.payment_session?.data ?? null,
      payment_data: payment.data ?? null,
      order: order?.id
        ? {
            id: order.id,
            display_id: order.display_id,
            email: order.email ?? null,
            // gift cards only (card 125456f5): the "money arrived" mail speaks of no parcel
            ...(cartHasGiftCardPurchase(order.items) && !cartHasGoods(order.items) ? { digital: true as const } : {}),
            ...(collectedInShop(order.shipping_methods) ? { store_pickup: true as const } : {}),
          }
        : null,
    }
  },
})

/*
  THE MODULE'S OWN ANSWER IS AMBIGUOUS, SO WE ASK. Measured in
  @medusajs/notification 2.20.1 (createNotifications_): a key already sent
  creates nothing (empty answer), and a key whose earlier send FAILED is sent
  again, also with an empty answer. So "already sent" is read from the
  notification list: a notification matching the filter whose status is not
  failure. The `idempotency_key` filter is the one the module filters on
  internally; the public filter type does not name it, hence the cast.
*/
const notificationSent = async (
  container: MedusaContainer,
  filters: { idempotency_key?: string; resource_id?: string; template?: string }
): Promise<boolean> => {
  // a collecting test shop's mails are in the collector, not in the notification module (task teszt-levelgyujto-commerce)
  if (webshopMailCollects()) return collectedMailKept(container, filters)
  const notifications = container.resolve(Modules.NOTIFICATION) as unknown as {
    listNotifications(filters: Record<string, unknown>): Promise<{ status?: string }[]>
  }
  const found = await notifications.listNotifications(filters)
  return found.some((notification) => notification.status !== "failure")
}

/** The Medusa side of the "feladtuk" mail (`prepareShippedMail`). */
export const shippedMailOperations = (container: MedusaContainer): ShippedDeps => ({
  loadOrder: async (orderId): Promise<ShippedOrder | null> => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "order",
      filters: { id: orderId },
      fields: [
        "id",
        "display_id",
        "email",
        "total",
        "items.id",
        "items.title",
        "items.product_title",
        "items.variant_title",
        ...DEFAULT_VARIANT_FIELDS,
        "items.quantity",
        "items.metadata",
        "items.product_id",
        "items.product_handle",
        "shipping_address.postal_code",
        "shipping_address.city",
        "shipping_address.address_1",
        "shipping_methods.name",
        "shipping_methods.shipping_option_id",
        "shipping_methods.data",
        // the order's language, for the delivery method's name
        "metadata",
        "payment_collections.status",
        "payment_collections.payments.provider_id",
        "payment_collections.payments.canceled_at",
        "payment_collections.payment_sessions.provider_id",
      ],
    })
    const order = data?.[0] as any
    if (!order) return null
    const method = (order.shipping_methods ?? []).filter(Boolean).at(-1)
    const point = (key: string) => {
      const p = method?.data?.[key]
      return p?.name
        ? {
            name: String(p.name),
            address: String(p.address ?? ""),
            // a GLS point's kind (G1), for the mail's logo
            type: typeof p.type === "string" ? p.type : null,
          }
        : null
    }
    const address = order.shipping_address
    return {
      id: order.id,
      display_id: order.display_id,
      email: order.email ?? null,
      total: orderTotalNumber(order.total, `The total of order ${order.id}`),
      cash_on_delivery: roleOf(order, buildProviderRoleMap()) === "COD",
      items: (order.items ?? []).filter(Boolean).map((item: any) => ({
        title: lineTitle(item),
        quantity: medusaNumber(item.quantity, `The quantity of item ${item.id}`),
        fee: isCashOnDeliveryFeeLineItem(item),
        product_id: item.product_id ?? null,
        product_handle: item.product_handle ?? null,
      })),
      method_name: englishMail(order.metadata) ? englishShippingName(method) : String(method?.name ?? ""),
      foxpost_point: point("foxpost_pickup_point"),
      gls_point: point("gls_pickup_point"),
      mpl_point: mplPointOf(method?.data?.mpl_pickup_point),
      shipping_address: [
        [address?.postal_code, address?.city].filter(Boolean).join(" "),
        address?.address_1,
      ]
        .filter(Boolean)
        .join(", "),
    }
  },

  alreadySent: (key) => notificationSent(container, { idempotency_key: key }),

  // V3.3: what the OS projected into the product knowledge module (the approved `usage` copy block, the `dosing` fact) and
  // the products' category chains, for the fallback scope
  usageGuides: async (productIds) => {
    const service = container.resolve(PRODUCT_KNOWLEDGE_MODULE) as ProductKnowledgeModuleService
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const [copies, facts, products, categories] = await Promise.all([
      service.listProductKnowledgeCopies({ product_id: productIds, block: "usage" }),
      service.listProductKnowledgeFacts({ product_id: productIds, field: "dosing" }),
      query.graph({ entity: "product", filters: { id: productIds }, fields: ["id", "categories.id"] }),
      query.graph({ entity: "product_category", fields: ["id", "name", "parent_category_id"] }),
    ])
    const tree = new Map(
      (categories.data as { id: string; name: string; parent_category_id: string | null }[]).map((c) => [
        c.id,
        { name: c.name, parentId: c.parent_category_id },
      ])
    )
    const usage = new Map(copies.map((row) => [row.product_id, row.body]))
    // the OS projects only VERIFIED, public facts (D5); the same gate again here, at the mail
    const dosing = new Map(
      facts.filter((row) => row.status === "VERIFIED" && row.public).map((row) => [row.product_id, row.value])
    )
    return new Map(
      productIds.map((id) => {
        const product = (products.data as { id: string; categories?: { id: string }[] | null }[]).find(
          (p) => p.id === id
        )
        return [
          id,
          {
            usage: usage.get(id) ?? null,
            dosing: dosing.get(id) ?? null,
            categories: categoryChains((product?.categories ?? []).map((c) => c.id), tree),
          },
        ]
      })
    )
  },
})

/** The Medusa side of the status mails (`prepareStatusMail`). */
export const statusMailOperations = (container: MedusaContainer): StatusMailDeps => ({
  loadOrder: orderMailOperations(container, true).loadOrder,
  alreadySent: (key) => notificationSent(container, { idempotency_key: key }),
  shippedMailSent: (orderId) => notificationSent(container, { resource_id: orderId, template: "order-shipped" }),
  refundsOf: async (orderId) => {
    try {
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const { data } = await query.graph({ entity: "order", filters: { id: orderId }, fields: ORDER_REFUND_FIELDS })
      const order = data?.[0] as RefundOrder | undefined
      if (!order) return null
      // the mail is of this very status, so it is not read back
      const parts = await orderRefundsOf(container, [{ order, business: "closed_unsuccessfully" }], calledOffMoneyParts)
      return parts.get(orderId) ?? null
    } catch (error) {
      const logger = container.resolve(ContainerRegistrationKeys.LOGGER) as { warn(message: string): void }
      logger.warn(`order ${orderId}: the closing mail's refunds could not be read (${(error as Error)?.name ?? "error"})`)
      return null
    }
  },
  pickupDroppedOf: async (orderId) => {
    try {
      const pickup = await computePickupState(pickupStateOperations(container), orderId)
      return (pickup.state === "preparing" || pickup.state === "contact") && pickup.items.length > 0
    } catch (error) {
      const logger = container.resolve(ContainerRegistrationKeys.LOGGER) as { warn(message: string): void }
      logger.warn(`order ${orderId}: the closing mail's pickup part could not be read (${(error as Error)?.name ?? "error"})`)
      return false
    }
  },
})

/** The Medusa side of the "csúszik" mail (`preparePaymentDelayedMail`). */
export const paymentDelayedMailOperations = (container: MedusaContainer): PaymentDelayedDeps => ({
  loadOrder: orderMailOperations(container).loadOrder,
  alreadySent: (key) => notificationSent(container, { idempotency_key: key }),
})

/** The Medusa side of the split notice (`prepareOrderSplitMail`). */
export const orderSplitMailOperations = (container: MedusaContainer): OrderSplitMailDeps => ({
  loadOrder: orderMailOperations(container).loadOrder,
  alreadySent: (key) => notificationSent(container, { idempotency_key: key }),
})

/** The Medusa side of the payment link's mail (`preparePaymentLinkMail`). */
export const paymentLinkMailOperations = (container: MedusaContainer): PaymentLinkMailDeps => ({
  loadOrder: orderMailOperations(container).loadOrder,
  alreadySent: (key) => notificationSent(container, { idempotency_key: key }),
})
