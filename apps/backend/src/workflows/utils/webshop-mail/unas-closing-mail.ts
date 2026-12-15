import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { parseOrderLocale } from "../order-locale"
import { deliverShopMail } from "./deliver"
import { storefrontPageUrl } from "./order-view-url"
import { webshopMailEnglish, webshopMailRenderer } from "./os-mail-render"
import type { MailRenderFacts } from "./outbox-delivery"
import type { MailToSend } from "./prepare"
import { operationsOrSkip } from "./send"

/**
 * THE OLD SHOP'S CLOSING MAIL (V1 K6, slice 3; plan v3 section 4): one mail to an imported UNAS customer who has not signed in to the
 * new shop yet. The OS renders it (`WEBSHOP_UNAS_CLOSING`, acropora-os #3523; the text is Balázs's to approve), the shop sends the
 * storefront's forgot-password page and the day the old shop closes. NO reset token: Medusa's lives a fixed 15 minutes, and this
 * mail is read days later; the forgot-password page makes the placeholder identity for such a customer (#1096) and mails a fresh link.
 *
 * Behind its own switch, `ACROPORA_UNAS_CLOSING_MAIL=on`, like every OS-rendered customer mail; on the test shop the mail provider's
 * redirect takes every mail. ONE mail per customer, ever (the outbox key is the customer's id). Never throws; logs the customer id
 * and the kind only.
 */
export const UNAS_CLOSING_MAIL_ENV = "ACROPORA_UNAS_CLOSING_MAIL"
export const FORGOT_PASSWORD_PATH = "elfelejtett-jelszo"

export const unasClosingMailOn = (env: NodeJS.ProcessEnv = process.env): boolean => env[UNAS_CLOSING_MAIL_ENV]?.trim() === "on"

export type UnasClosingInput = { customer_id: string; to: string; name: string | null; language: string; closes_at: string }
export type UnasClosingResult =
  | { sent: true }
  | { sent: false; reason: "switch_off" | "mail_off" | "os_renderer_off" | "no_storefront_url" | "queued" | "failed" }

export const notifyUnasClosing = async (
  container: MedusaContainer,
  input: UnasClosingInput,
  env: NodeJS.ProcessEnv = process.env
): Promise<UnasClosingResult> => {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  try {
    if (!unasClosingMailOn(env)) return { sent: false, reason: "switch_off" }
    if (!operationsOrSkip(env)) return { sent: false, reason: "mail_off" }
    if (webshopMailRenderer(env) !== "os") return { sent: false, reason: "os_renderer_off" }
    const locale = (webshopMailEnglish(env) && parseOrderLocale(input.language)) || "hu"
    const page = storefrontPageUrl(env, locale, FORGOT_PASSWORD_PATH)
    if (!page) return { sent: false, reason: "no_storefront_url" }
    const render: MailRenderFacts = {
      template: "unas-closing",
      facts: { forgot_password_url: page, closes_at: input.closes_at },
    }
    const mail: MailToSend & { render: MailRenderFacts } = {
      to: input.to,
      template: "unas-closing",
      idempotency_key: `unas-closing:${input.customer_id}`,
      resource_id: input.customer_id,
      // never sent as it is: the OS renders the text, and the renderer switch is checked above
      content: { subject: "", text: "", html: "" },
      render,
      common: { customer_name: input.name, order_created_at: null, locale, order_view_url: null },
    }
    const delivery = await deliverShopMail(container, mail, env)
    return delivery.sent ? { sent: true } : { sent: false, reason: "queued" }
  } catch (error) {
    logger.warn(`unas closing mail for customer ${input.customer_id}: not sent (${(error as Error)?.name ?? "error"})`)
    return { sent: false, reason: "failed" }
  }
}
