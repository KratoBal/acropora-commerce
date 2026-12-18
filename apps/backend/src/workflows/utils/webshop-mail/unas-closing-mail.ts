import type { Logger } from "@medusajs/framework/types"

import { type BrevoMail, type BrevoTransactionalConfig, brevoSendUncertain, brevoTransactionalConfig } from "./brevo-transactional"
import { renderRequest } from "./facts"
import { storefrontPageUrl } from "./order-view-url"
import { type OsMailRenderConfig, type OsRenderResult, osMailRenderConfig } from "./os-mail-render"
import type { TestMailInput } from "../../../modules/test-mail/service"
import { mailAsSent } from "./send"

/**
 * THE OLD SHOP'S CLOSING MAIL (V1 K6, slice 3; Balázs 2026-12-15: BEFORE the switch, to every registered UNAS customer, sent by Brevo).
 * The OS renders it (`WEBSHOP_UNAS_CLOSING`, acropora-os #3523 and #3525; the text is Balázs's to approve), the shop hands it the new
 * shop's address, the forgot-password page and the day the old shop closes. NO reset token: Medusa's lives a fixed 15 minutes, and this
 * mail is read days later; at the first sign-in the old password works (the lazy transfer, #1096), the forgot-password page is the
 * fallback.
 *
 * Behind its own switch, `ACROPORA_UNAS_CLOSING_MAIL=on`, and Brevo's key plus a verified sender (`ACROPORA_UNAS_CLOSING_SENDER`). The
 * shop's test redirect (`ACROPORA_WEBSHOP_MAIL_REDIRECT_TO`) takes it like every shop mail: on the test shop it goes to the redirect
 * address. Never throws; logs the UNAS id and the kind only.
 */
export const UNAS_CLOSING_MAIL_ENV = "ACROPORA_UNAS_CLOSING_MAIL"
export const UNAS_CLOSING_SENDER_ENV = "ACROPORA_UNAS_CLOSING_SENDER"
export const FORGOT_PASSWORD_PATH = "elfelejtett-jelszo"

export const unasClosingMailOn = (env: NodeJS.ProcessEnv = process.env): boolean => env[UNAS_CLOSING_MAIL_ENV]?.trim() === "on"

export type UnasClosingInput = { unas_id: string; to: string; name: string | null; closes_at: string }
export type UnasClosingResult =
  | { sent: true }
  | {
      sent: false
      reason:
        | "switch_off"
        | "os_renderer_off"
        | "brevo_off"
        | "no_storefront_url"
        | "render_failed"
        | "send_failed"
        /** Brevo may have taken it (no answer, a timeout, a 5xx): it must not be sent again (barracuda 74868) */
        | "send_uncertain"
    }

export type UnasClosingDeps = {
  logger: Pick<Logger, "warn">
  render: (request: ReturnType<typeof renderRequest>, config: OsMailRenderConfig) => Promise<OsRenderResult>
  send: (config: BrevoTransactionalConfig, mail: BrevoMail) => Promise<void>
  /** A collecting test shop keeps the mail here instead of sending it (task teszt-levelgyujto-commerce). */
  collect: (mail: TestMailInput) => Promise<unknown>
}

/** Whether a send could go now: the switch, the OS renderer, Brevo and the storefront's https address. */
export const unasClosingReady = (env: NodeJS.ProcessEnv = process.env): UnasClosingResult => {
  if (!unasClosingMailOn(env)) return { sent: false, reason: "switch_off" }
  if (!osMailRenderConfig(env)) return { sent: false, reason: "os_renderer_off" }
  if (!brevoTransactionalConfig(UNAS_CLOSING_SENDER_ENV, env)) return { sent: false, reason: "brevo_off" }
  if (!storefrontPageUrl(env, "hu", "")) return { sent: false, reason: "no_storefront_url" }
  return { sent: true }
}

export const notifyUnasClosing = async (
  deps: UnasClosingDeps,
  input: UnasClosingInput,
  env: NodeJS.ProcessEnv = process.env
): Promise<UnasClosingResult> => {
  let stage: "render" | "redirect" | "brevo" = "render"
  try {
    const ready = unasClosingReady(env)
    if (!ready.sent) return ready
    const osConfig = osMailRenderConfig(env)!
    const brevo = brevoTransactionalConfig(UNAS_CLOSING_SENDER_ENV, env)!
    // the UNAS has no language per customer: Hungarian, like the old shop
    const request = renderRequest("unas-closing", {
      customer_name: input.name,
      order_created_at: null,
      locale: "hu",
      order_view_url: null,
      new_shop_url: storefrontPageUrl(env, "hu", "")!,
      forgot_password_url: storefrontPageUrl(env, "hu", FORGOT_PASSWORD_PATH)!,
      closes_at: input.closes_at,
    })
    const rendered = await deps.render(request, osConfig)
    if (!rendered.ok) {
      deps.logger.warn(`unas closing mail for UNAS customer ${input.unas_id}: not rendered (${rendered.kind})`)
      return { sent: false, reason: "render_failed" }
    }
    // the shop's test redirect: on the test shop every mail goes to the redirect address, saying who it was meant for
    stage = "redirect"
    const content = { subject: rendered.subject, text: rendered.text, html: rendered.html }
    const out = mailAsSent({ to: input.to, content }, env)
    if (out.kind === "collect") {
      // a collecting test shop: kept, sent to nobody; one row per UNAS customer
      await deps.collect({ template: "unas-closing", resource_type: "unas_customer", resource_id: input.unas_id, idempotency_key: `unas-closing:${input.unas_id}`, to: input.to, ...content })
      return { sent: true }
    }
    stage = "brevo"
    await deps.send(brevo, { to: out.to, ...out.content, tag: "unas-closing" })
    return { sent: true }
  } catch (error) {
    deps.logger.warn(`unas closing mail for UNAS customer ${input.unas_id}: not sent (${(error as Error)?.message?.startsWith("BREVO_") ? (error as Error).message : ((error as Error)?.name ?? "error")})`)
    // before Brevo was asked nothing went out (a sure failure); after it, only Brevo's own 4xx is sure
    if (stage === "render") return { sent: false, reason: "render_failed" }
    if (stage === "redirect") return { sent: false, reason: "send_failed" }
    return { sent: false, reason: brevoSendUncertain(error) ? "send_uncertain" : "send_failed" }
  }
}
