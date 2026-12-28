import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { GIFT_CARD_MODULE } from "../../modules/gift-card"
import type GiftCardModuleService from "../../modules/gift-card/service"
import { GIFT_CARD_PURCHASE_METADATA_KEY, isGiftCardPurchaseLine } from "./gift-card-purchase"
import type { GiftCardOrder, GiftCardPurchaseRow, GiftCardRunOperations } from "./gift-card-purchase-run"
import { orderLocaleOf } from "./order-locale"
import { orderPaymentLock } from "./order-payment/lock"
import { isStripeTestKey } from "./order-payment/refund-measure"
import { capturePlainStripePayment } from "./plain-stripe-capture"
import { sharedCaptureOperations } from "./shared-stripe-capture-operations"
import { webshopMailCollects, webshopMailState } from "./webshop-mail-config"
import { webshopMailEnglish } from "./webshop-mail/os-mail-render"
import { collectedMailKept, sendShopMail } from "./webshop-mail/send"

/** The switch that lets the gift card job capture with a live key: Balázs's word on gift cards going live, not a default. */
export const GIFT_CARD_LIVE_ENV = "ACROPORA_GIFT_CARD_LIVE"

/**
 * THE JOB TAKES MONEY ONLY WITH A STRIPE TEST KEY, or once gift cards are let go live (`ACROPORA_GIFT_CARD_LIVE=on`; acrobot 71288:
 * the test shop only). The key is the provider's own (`STRIPE_API_KEY`); it is only looked at, never printed.
 *
 * IT IS THE ONE CONDITION OF SELLING A CARD TOO (card 7d973b2c; acrobot 83777). Until 2026-12-28 only the job asked it, so a shop with
 * the switch off still took the order, held the money and never made the card.
 */
export const giftCardCaptureAllowed = (env: NodeJS.ProcessEnv = process.env): boolean =>
  isStripeTestKey(env.STRIPE_API_KEY) || env[GIFT_CARD_LIVE_ENV]?.trim() === "on"

/** The storefront's own trial designs stand in for the OS's only in a shop that takes no real money. */
export const trialDesignsTaken = (env: NodeJS.ProcessEnv = process.env): boolean => isStripeTestKey(env.STRIPE_API_KEY)

/** May a gift card be bought now? Its money can be captured, and there is a design to put on it. What `/store/gift-card-designs` tells the page. */
export const giftCardsOnSale = (activeDesigns: number, env: NodeJS.ProcessEnv = process.env): boolean =>
  giftCardCaptureAllowed(env) && (activeDesigns > 0 || trialDesignsTaken(env))

/**
 * A DESIGN'S PICTURE AS A MAIL CAN SHOW IT (slice S3): an https address as it is; a shop path on the storefront's https origin;
 * anything else (no picture, no storefront, http) is none.
 */
export const designImageAddress = (imageUrl: string | null, shopUrl: string | null): string | null => {
  if (!imageUrl) return null
  if (/^https:\/\/[^\s]+$/.test(imageUrl)) return imageUrl
  if (shopUrl && /^\/(?![/\\])[^\s\\]*$/.test(imageUrl)) return `${shopUrl}${imageUrl}`
  return null
}

/** The storefront's https origin, for the code mail's "where to use it" line; null without one. */
export const giftCardShopUrl = (env: NodeJS.ProcessEnv = process.env): string | null => {
  const base = env.ACROPORA_WEBSHOP_URL?.trim()
  if (!base) return null
  try {
    const url = new URL(base)
    return url.protocol === "https:" ? url.origin : null
  } catch {
    return null
  }
}

/** The rows with something left to do (the job's `open()`); measured on a real Postgres in the module's integration spec. */
export const GIFT_CARD_OPEN_FILTER = {
  $or: [
    { state: ["placed", "paid", "issuing"] },
    { state: "sent", confirmed_at: null },
    { state: "sent", notified_at: null, to_self: false },
  ],
}

const dateOrNull = (value: unknown): Date | null => (value ? new Date(value as string) : null)

const rowOf = (row: any): GiftCardPurchaseRow => ({
  id: row.id,
  order_id: row.order_id,
  display_id: row.display_id ?? null,
  state: row.state,
  design_id: row.design_id,
  amount: Number(row.amount),
  message: row.message ?? "",
  from_name: row.from_name ?? "",
  buyer_email: row.buyer_email,
  recipient_email: row.recipient_email ?? null,
  to_self: row.to_self === true,
  send_at: dateOrNull(row.send_at),
  expires_at: new Date(row.expires_at),
  gift_card_id: row.gift_card_id ?? null,
  issued_at: dateOrNull(row.issued_at),
  confirmed_at: dateOrNull(row.confirmed_at),
  notified_at: dateOrNull(row.notified_at),
  attempts: Number(row.attempts ?? 0),
  next_attempt_at: dateOrNull(row.next_attempt_at),
})

/** The Medusa side of `runGiftCardPurchases`. */
export const giftCardRunOperations = (
  container: MedusaContainer,
  env: NodeJS.ProcessEnv = process.env
): GiftCardRunOperations => {
  const giftCards = container.resolve<GiftCardModuleService>(GIFT_CARD_MODULE)
  const lock = orderPaymentLock(container)
  return {
    newOrders: async (since) => {
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const { data } = await query.graph({
        entity: "order",
        filters: { created_at: { $gte: since } },
        fields: ["id", "display_id", "email", "created_at", "items.id", "items.metadata"],
      })
      const found: GiftCardOrder[] = []
      for (const order of (data ?? []) as any[]) {
        const line = (order.items ?? []).find(isGiftCardPurchaseLine)
        if (!line) continue
        found.push({
          order_id: order.id,
          display_id: typeof order.display_id === "number" ? order.display_id : null,
          email: order.email ?? null,
          created_at: new Date(order.created_at),
          purchase: line.metadata?.[GIFT_CARD_PURCHASE_METADATA_KEY],
        })
      }
      if (!found.length) return []
      const known = await giftCards.listGiftCardPurchases({ order_id: found.map((order) => order.order_id) }, { select: ["order_id"] })
      const recorded = new Set(known.map((row: any) => row.order_id))
      return found.filter((order) => !recorded.has(order.order_id))
    },

    record: (input) => giftCards.recordGiftCardPurchase(input),

    open: async () => {
      const rows = await giftCards.listGiftCardPurchases(GIFT_CARD_OPEN_FILTER as never)
      return rows.map(rowOf)
    },

    // under the order's payment lock, as Kiszállítás's capture: one money step at a time on an order
    capture: (orderId) => lock(orderId, () => capturePlainStripePayment(orderId, sharedCaptureOperations(container))),

    orderLocale: async (orderId) => {
      // the same rule as every other shop mail: English only with the switch on (`deliver.ts`)
      if (!webshopMailEnglish(env)) return "hu"
      const { data } = await container
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({ entity: "order", filters: { id: orderId }, fields: ["id", "metadata"] })
      return orderLocaleOf((data?.[0] as { metadata?: Record<string, unknown> | null } | undefined)?.metadata)
    },

    orderCanceled: async (orderId) => {
      const { data } = await container
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({ entity: "order", filters: { id: orderId }, fields: ["id", "status", "canceled_at"] })
      const order = data?.[0] as { status?: string; canceled_at?: unknown } | undefined
      return !order || order.status === "canceled" || !!order.canceled_at
    },

    step: (input) => giftCards.stepGiftCardPurchase(input),

    issue: (input) => giftCards.issueGiftCardForPurchase(input),

    disableCard: async (giftCardId) => {
      await giftCards.disableGiftCard(giftCardId)
    },

    designImage: async (designId) => {
      const [design] = await giftCards.listGiftCardDesigns({ slug: designId }, { take: 1, select: ["image_url"] })
      return designImageAddress(design?.image_url ?? null, giftCardShopUrl(env))
    },

    mailDelivered: async (idempotencyKey) => {
      // a collecting test shop keeps the mail in the collector (task teszt-levelgyujto-commerce)
      if (webshopMailCollects(env)) return collectedMailKept(container, { idempotency_key: idempotencyKey })
      const [sent] = await container
        .resolve(Modules.NOTIFICATION)
        // the filter's type does not name the key, the module filters by it itself (its own dedup, @medusajs/notification 2.x)
        .listNotifications({ idempotency_key: idempotencyKey } as never, { take: 1, select: ["id", "status"] })
      return (sent as { status?: string } | undefined)?.status === "success"
    },

    send: async (mail) => {
      await sendShopMail(container, mail, env)
    },

    captureAllowed: giftCardCaptureAllowed(env),
    mailOn: webshopMailState(env) === "on",
    shopUrl: giftCardShopUrl(env),
    now: () => new Date(),
  }
}
