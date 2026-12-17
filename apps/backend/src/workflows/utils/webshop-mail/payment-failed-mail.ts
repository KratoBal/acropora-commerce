import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { STRIPE_PROVIDER_ID } from "../stripe-config"
import { createStripeReader, type StripeReader } from "../stripe-settlement/reader"
import { deliverShopMail } from "./deliver"
import { customerNameOf, type WebshopMailFactsOf } from "./facts"
import { storefrontPageUrl } from "./order-view-url"
import { webshopMailRenderer } from "./os-mail-render"
import type { MailRenderFacts } from "./outbox-delivery"
import type { MailToSend } from "./prepare"
import { operationsOrSkip } from "./send"

/**
 * THE "SIKERTELEN FIZETÉS" MAIL (card cdb171a9; Balázs's UNAS text 8, 2026-12-17): the card was refused at the checkout, no order exists, and the
 * customer is told where to pay again.
 *
 * THE SHOP LEARNS OF A REFUSAL FROM THE BROWSER, SO THE BROWSER IS NOT BELIEVED (the storefront calls `POST /store/carts/:id/payment-failed` when
 * Stripe refuses the card). Nothing in the request says what happened: the backend reads the cart's PaymentIntent from Stripe (the read-only
 * door, `stripe-settlement/reader.ts`: a GET of `payment_intents/pi_...`, no path to a write) and mails only when STRIPE says the last attempt
 * failed (`last_payment_error` present, the intent waiting for a new payment method). A request on a cart that did not fail, or whose retry
 * already succeeded or is processing, mails nothing. So the route cannot be used to make the shop mail a stranger's address: it only repeats a
 * refusal Stripe itself recorded, once per attempt (the key carries the attempt's charge), and the route is rate-limited per cart.
 *
 * OS-RENDERED ONLY (no built-in text, like the password reset mail), with its per-event switch. NEVER throws: the customer is already looking at
 * the card form's own error.
 */
export type PaymentFailedResult =
  | { sent: true }
  | {
      sent: false
      reason:
        | "mail_off"
        | "os_renderer_off"
        | "no_storefront_url"
        | "cart_missing"
        | "no_email"
        | "no_card_session"
        | "not_failed"
        | "stripe_unreadable"
        | "queued"
        | "event_off"
        | "failed"
    }

export type PaymentFailedCart = {
  id: string
  email: string | null
  /** whole forint, as Medusa booked the cart; null when it cannot be read */
  total: number | null
  name: string | null
  /** the cart's Stripe PaymentIntent ids (a shared split payment names the same one on both carts) */
  intent_ids: string[]
}

export type PaymentFailedDeps = {
  loadCart(cartId: string): Promise<PaymentFailedCart | null>
  readIntent: StripeReader
}

const INTENT_ID = /^pi_[A-Za-z0-9]+$/

/** What Stripe says about an attempt: failed means an error is recorded AND the intent waits for a new payment method. */
export const failedAttemptOf = (body: any): { key: string } | null => {
  if (!body || typeof body !== "object") return null
  const error = body.last_payment_error
  if (!error || typeof error !== "object") return null
  if (body.status !== "requires_payment_method") return null
  const charge = typeof body.latest_charge === "string" && body.latest_charge ? body.latest_charge : null
  const code = typeof error.code === "string" && error.code ? error.code : "error"
  return { key: `${body.id}:${charge ?? code}` }
}

export const cartOperations = (container: MedusaContainer): Pick<PaymentFailedDeps, "loadCart"> => ({
  loadCart: async (cartId) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "cart",
      filters: { id: cartId },
      fields: [
        "id",
        "email",
        "total",
        "billing_address.first_name",
        "billing_address.last_name",
        "shipping_address.first_name",
        "shipping_address.last_name",
        "payment_collection.payment_sessions.provider_id",
        "payment_collection.payment_sessions.data",
      ],
    })
    const cart = data?.[0] as any
    if (!cart) return null
    const sessions: any[] = cart.payment_collection?.payment_sessions ?? []
    const total = Number(cart.total)
    return {
      id: cart.id,
      email: typeof cart.email === "string" ? cart.email.trim() || null : null,
      total: Number.isFinite(total) ? Math.round(total) : null,
      name: customerNameOf(cart.billing_address) ?? customerNameOf(cart.shipping_address),
      intent_ids: sessions
        .filter((session) => session?.provider_id === STRIPE_PROVIDER_ID)
        .map((session) => session?.data?.id)
        .filter((value): value is string => typeof value === "string" && INTENT_ID.test(value)),
    }
  },
})

type SkipReason = Exclude<Extract<PaymentFailedResult, { sent: false }>["reason"], "queued" | "event_off" | "failed">
export type PreparedPaymentFailed =
  | { action: "send"; mail: MailToSend & { render: MailRenderFacts } }
  | { action: "skip"; reason: SkipReason }

/**
 * THE DECISION: the gates, the cart, Stripe's word. It is awaited by the route BEFORE it answers (the storefront drops the cart's payment sessions,
 * and with them a shared payment's intent, right after this call: a read made later would find them gone or cancelled), while the DELIVERY below is not.
 */
export const preparePaymentFailed = async (
  cartId: string,
  deps: PaymentFailedDeps,
  env: NodeJS.ProcessEnv = process.env
): Promise<PreparedPaymentFailed> => {
  if (!operationsOrSkip(env)) return { action: "skip", reason: "mail_off" }
  if (webshopMailRenderer(env) !== "os") return { action: "skip", reason: "os_renderer_off" }
  const cart = await deps.loadCart(cartId)
  if (!cart) return { action: "skip", reason: "cart_missing" }
  if (!cart.email) return { action: "skip", reason: "no_email" }
  if (cart.intent_ids.length === 0) return { action: "skip", reason: "no_card_session" }

  let attempt: { key: string } | null = null
  for (const intentId of cart.intent_ids) {
    const response = await deps.readIntent(`payment_intents/${intentId}`)
    if (response.status !== 200) return { action: "skip", reason: "stripe_unreadable" }
    attempt = failedAttemptOf(response.body)
    if (attempt) break
  }
  if (!attempt) return { action: "skip", reason: "not_failed" }

  // the checkout's language is not known here: Hungarian (every mail is, unless the English mails are on and the request names a language)
  const locale = "hu" as const
  const retryUrl = storefrontPageUrl(env, locale, "cart")
  if (!retryUrl) return { action: "skip", reason: "no_storefront_url" }

  const facts: WebshopMailFactsOf["payment-failed"] = {
    customer_name: cart.name,
    order_created_at: null,
    locale,
    order_view_url: null,
    retry_url: retryUrl,
    amount: cart.total,
  }
  return {
    action: "send",
    mail: {
      to: cart.email,
      template: "payment-failed",
      idempotency_key: `payment-failed:${attempt.key}`,
      resource_id: cart.id,
      // never sent as it is: the OS renders the text, and the renderer switch is checked above
      content: { subject: "", text: "", html: "" },
      render: { template: "payment-failed", facts } as MailRenderFacts,
      common: { customer_name: cart.name, order_created_at: null, locale, order_view_url: null },
    },
  }
}

/** The delivery of a prepared mail. Never throws. */
export const deliverPaymentFailed = async (
  container: MedusaContainer,
  cartId: string,
  mail: MailToSend & { render: MailRenderFacts },
  env: NodeJS.ProcessEnv = process.env
): Promise<PaymentFailedResult> => {
  try {
    const delivery = await deliverShopMail(container, mail, env)
    if (delivery.sent) return { sent: true }
    return { sent: false, reason: "skipped" in delivery ? "event_off" : "queued" }
  } catch (error) {
    warn(container, cartId, error)
    return { sent: false, reason: "failed" }
  }
}

const warn = (container: MedusaContainer, cartId: string, error: unknown) => {
  try {
    // the cart id and the error kind only: no address, no Stripe text
    container
      .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      .warn(`cart ${cartId}: the payment failed mail was not sent (${(error as Error)?.name ?? "error"})`)
  } catch {
    // no logger: nothing to say it to
  }
}

/** Both steps, awaited. Never throws. */
export const notifyPaymentFailed = async (
  container: MedusaContainer,
  cartId: string,
  deps: PaymentFailedDeps,
  env: NodeJS.ProcessEnv = process.env
): Promise<PaymentFailedResult> => {
  try {
    const prepared = await preparePaymentFailed(cartId, deps, env)
    if (prepared.action === "skip") return { sent: false, reason: prepared.reason }
    return await deliverPaymentFailed(container, cartId, prepared.mail, env)
  } catch (error) {
    warn(container, cartId, error)
    return { sent: false, reason: "failed" }
  }
}

/** The Stripe reader of this process, or null without a key (a shop that takes no card). */
export const stripeReaderOf = (env: NodeJS.ProcessEnv = process.env): StripeReader | null => {
  const key = env.STRIPE_API_KEY?.trim()
  // a refusal is reported while the customer waits: a short cap, not the feed's fifteen seconds
  return key ? createStripeReader(key, fetch, 4000) : null
}
