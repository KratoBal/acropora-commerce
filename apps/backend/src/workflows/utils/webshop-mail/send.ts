import type { CreateNotificationDTO } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"

import { TEST_MAIL_MODULE } from "../../../modules/test-mail"
import type { TestMailCollector } from "../../../modules/test-mail/service"

import {
  WEBSHOP_MAIL_REDIRECT_ENV,
  WEBSHOP_SHOP_ENV,
  webshopMailBlockedWithoutRedirect,
  webshopMailCollects,
  webshopMailRedirect,
  webshopMailState,
} from "../webshop-mail-config"
import type { MailToSend } from "./prepare"

/**
 * Off means silent: without the switch and its keys there is no email provider,
 * and the subscribers do nothing at all (no query, no split completion).
 */
export const operationsOrSkip = (env: NodeJS.ProcessEnv = process.env): boolean =>
  webshopMailState(env) === "on"

type NotificationModule = {
  createNotifications(data: CreateNotificationDTO): Promise<unknown>
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/**
 * Where a mail goes. On a test shop that collects (the default, `webshopMailCollects`) it goes NOWHERE: the caller keeps it in the
 * collector, with its real recipient and content. Otherwise: the recipient and the content as they leave. With the test redirect on,
 * the mail goes to the redirect address and says, in the subject and at the top of both bodies, who it was meant for. A redirect
 * value that is set but not one address stops the mail (it throws, the outbox keeps the row and its error): it never falls back to
 * the real recipient.
 */
export type ShopMailOut = { kind: "collect" } | { kind: "send"; to: string; content: MailToSend["content"] }

export const mailAsSent = (mail: Pick<MailToSend, "to" | "content">, env: NodeJS.ProcessEnv = process.env): ShopMailOut => {
  if (webshopMailCollects(env)) return { kind: "collect" }
  return { kind: "send", ...mailAsSentWithoutCollector(mail, env) }
}

const mailAsSentWithoutCollector = (
  mail: Pick<MailToSend, "to" | "content">,
  env: NodeJS.ProcessEnv
): { to: string; content: MailToSend["content"] } => {
  const redirect = webshopMailRedirect(env)
  // a NOT-production shop without a redirect never mails the real recipient (acrobot 75952): the throw keeps the outbox row and its error
  if (webshopMailBlockedWithoutRedirect(env))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `this is not a production shop (${WEBSHOP_SHOP_ENV} is not "production") and ${WEBSHOP_MAIL_REDIRECT_ENV} is not set: the mail is not sent`
    )
  if (redirect.kind === "off") return { to: mail.to, content: mail.content }
  if (redirect.kind === "invalid")
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `${WEBSHOP_MAIL_REDIRECT_ENV} is set but is not one e-mail address: the mail is not sent`
    )
  const note = `TESZT: az eredeti címzett ${mail.to}`
  return {
    to: redirect.address,
    content: {
      subject: `[${note}] ${mail.content.subject}`,
      text: `${note}\n\n${mail.content.text}`,
      html: `<p><strong>${escapeHtml(note)}</strong></p>${mail.content.html}`,
    },
  }
}

/** The mails whose resource is not an order (a sign-up, a customer, a cart): the notification's `resource_type`. */
const SIGN_UP_RESOURCE: Partial<Record<MailToSend["template"], string>> = {
  "newsletter-confirm": "newsletter_subscriber",
  "stock-alert-confirm": "stock_alert_subscription",
  "stock-alert-arrival": "stock_alert_subscription",
  "password-reset": "customer",
  "google-link-confirm": "customer",
  "google-linked": "customer",
  "address-confirm": "customer",
  "staff-cart-link": "cart",
}

/**
 * "IS THIS MAIL ALREADY OUT?" ON A COLLECTING TEST SHOP: the notification module never sees a collected mail, so asking it would
 * answer "no" forever and the mail would be prepared again and again. There the collector answers (a kept row with these fields).
 */
export const collectedMailKept = async (
  container: ShopMailContainer,
  filters: { idempotency_key?: string; resource_id?: string; template?: string }
): Promise<boolean> => {
  const collector = container.resolve(TEST_MAIL_MODULE) as {
    listTestMails(filters: Record<string, unknown>, config: Record<string, unknown>): Promise<unknown[]>
  }
  return (await collector.listTestMails(filters, { take: 1, select: ["id"] })).length > 0
}

/** The container's two modules a shop mail may go to: the collector exists on a test shop only. */
export type ShopMailContainer = { resolve(key: string): unknown }

/** One mail through the email channel, or, on a collecting test shop, into the collector; the idempotency key keeps it single. */
export const sendShopMail = async (container: ShopMailContainer, mail: MailToSend, env: NodeJS.ProcessEnv = process.env) => {
  const out = mailAsSent(mail, env)
  if (out.kind === "collect") {
    // the collector is loaded on every shop that is not production; without it the mail stops (it throws), it is never sent instead
    const collector = container.resolve(TEST_MAIL_MODULE) as TestMailCollector
    await collector.capture({
      template: mail.template,
      trigger_type: mail.trigger ?? mail.template,
      resource_type: SIGN_UP_RESOURCE[mail.template] ?? "order",
      resource_id: mail.resource_id,
      idempotency_key: mail.idempotency_key,
      to: mail.to,
      subject: mail.content.subject,
      text: mail.content.text,
      html: mail.content.html,
    })
    return
  }
  const { to, content } = out
  const notifications = container.resolve(Modules.NOTIFICATION) as NotificationModule
  await notifications.createNotifications({
    to,
    channel: "email",
    template: mail.template,
    trigger_type: mail.trigger ?? mail.template,
    resource_id: mail.resource_id,
    // every shop mail is about an order, except the sign-ups' mails (their resource is the sign-up)
    resource_type: SIGN_UP_RESOURCE[mail.template] ?? "order",
    idempotency_key: mail.idempotency_key,
    content,
  })
}
