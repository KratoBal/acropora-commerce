import type { Logger } from "@medusajs/framework/types"

import { type BrevoMail, type BrevoTransactionalConfig, brevoSendUncertain, brevoTransactionalConfig } from "./brevo-transactional"
import type { renderRequest } from "./facts"
import { storefrontPageUrl } from "./order-view-url"
import { type OsMailRenderConfig, type OsRenderResult, osMailRenderConfig } from "./os-mail-render"
import type { TestMailInput } from "../../../modules/test-mail/service"
import { mailAsSent } from "./send"

/**
 * A MAIL SENT ONCE, BY A HAND-RUN SCRIPT, TO IMPORTED UNAS CUSTOMERS (the old shop's closing; the password setup). The OS renders it,
 * Brevo sends it, behind the mail's own switch and verified sender. The shop's test redirect
 * (`ACROPORA_WEBSHOP_MAIL_REDIRECT_TO`) takes it like every shop mail. Never throws; logs the UNAS id and the kind only.
 */
export type OneOffSpec = {
  template: "unas-closing" | "unas-password-setup"
  /** how the log names it */
  label: string
  switchEnv: string
  senderEnv: string
}

export type OneOffResult =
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

export type OneOffDeps = {
  logger: Pick<Logger, "warn">
  render: (request: ReturnType<typeof renderRequest>, config: OsMailRenderConfig) => Promise<OsRenderResult>
  send: (config: BrevoTransactionalConfig, mail: BrevoMail) => Promise<void>
  /** A collecting test shop keeps the mail here instead of sending it (task teszt-levelgyujto-commerce). */
  collect: (mail: TestMailInput) => Promise<unknown>
}

/** Whether a send could go now: the switch, the OS renderer, Brevo and the storefront's https address. */
export const oneOffReady = (spec: OneOffSpec, env: NodeJS.ProcessEnv): OneOffResult => {
  if (env[spec.switchEnv]?.trim() !== "on") return { sent: false, reason: "switch_off" }
  if (!osMailRenderConfig(env)) return { sent: false, reason: "os_renderer_off" }
  if (!brevoTransactionalConfig(spec.senderEnv, env)) return { sent: false, reason: "brevo_off" }
  if (!storefrontPageUrl(env, "hu", "")) return { sent: false, reason: "no_storefront_url" }
  return { sent: true }
}

/** `request` is built only when the mail can go: it may rely on the storefront's address. */
export const sendOneOff = async (
  spec: OneOffSpec,
  deps: OneOffDeps,
  input: { unas_id: string; to: string; request: () => ReturnType<typeof renderRequest> },
  env: NodeJS.ProcessEnv
): Promise<OneOffResult> => {
  let stage: "render" | "redirect" | "brevo" = "render"
  const who = `${spec.label} for UNAS customer ${input.unas_id}`
  try {
    const ready = oneOffReady(spec, env)
    if (!ready.sent) return ready
    const osConfig = osMailRenderConfig(env)!
    const brevo = brevoTransactionalConfig(spec.senderEnv, env)!
    const rendered = await deps.render(input.request(), osConfig)
    if (!rendered.ok) {
      deps.logger.warn(`${who}: not rendered (${rendered.kind})`)
      return { sent: false, reason: "render_failed" }
    }
    // the shop's test redirect: on the test shop every mail goes to the redirect address, saying who it was meant for
    stage = "redirect"
    const content = { subject: rendered.subject, text: rendered.text, html: rendered.html }
    const out = mailAsSent({ to: input.to, content }, env)
    if (out.kind === "collect") {
      // a collecting test shop: kept, sent to nobody; one row per UNAS customer
      await deps.collect({ template: spec.template, resource_type: "unas_customer", resource_id: input.unas_id, idempotency_key: `${spec.template}:${input.unas_id}`, to: input.to, ...content })
      return { sent: true }
    }
    stage = "brevo"
    await deps.send(brevo, { to: out.to, ...out.content, tag: spec.template })
    return { sent: true }
  } catch (error) {
    deps.logger.warn(`${who}: not sent (${(error as Error)?.message?.startsWith("BREVO_") ? (error as Error).message : ((error as Error)?.name ?? "error")})`)
    // before Brevo was asked nothing went out (a sure failure); after it, only Brevo's own 4xx is sure
    if (stage === "render") return { sent: false, reason: "render_failed" }
    if (stage === "redirect") return { sent: false, reason: "send_failed" }
    return { sent: false, reason: brevoSendUncertain(error) ? "send_uncertain" : "send_failed" }
  }
}
