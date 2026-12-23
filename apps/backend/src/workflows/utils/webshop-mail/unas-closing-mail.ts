import { renderRequest } from "./facts"
import { storefrontPageUrl } from "./order-view-url"
import { type OneOffDeps, type OneOffResult, type OneOffSpec, oneOffReady, sendOneOff } from "./unas-one-off-mail"

/**
 * THE OLD SHOP'S CLOSING MAIL (V1 K6, slice 3; Balázs 2026-12-15: BEFORE the switch, to every registered UNAS customer, sent by Brevo).
 * The OS renders it (`WEBSHOP_UNAS_CLOSING`, acropora-os #3523 and #3525; the text is Balázs's to approve), the shop hands it the new
 * shop's address, the forgot-password page and the day the old shop closes. NO reset token: Medusa's lives a fixed 15 minutes, and this
 * mail is read days later; at the first sign-in the old password works (the lazy transfer, #1096), the forgot-password page is the
 * fallback.
 *
 * Behind its own switch, `ACROPORA_UNAS_CLOSING_MAIL=on`, and Brevo's key plus a verified sender (`ACROPORA_UNAS_CLOSING_SENDER`).
 */
export const UNAS_CLOSING_MAIL_ENV = "ACROPORA_UNAS_CLOSING_MAIL"
export const UNAS_CLOSING_SENDER_ENV = "ACROPORA_UNAS_CLOSING_SENDER"
export const FORGOT_PASSWORD_PATH = "elfelejtett-jelszo"

const SPEC: OneOffSpec = {
  template: "unas-closing",
  label: "unas closing mail",
  switchEnv: UNAS_CLOSING_MAIL_ENV,
  senderEnv: UNAS_CLOSING_SENDER_ENV,
}

export type UnasClosingInput = { unas_id: string; to: string; name: string | null; closes_at: string }
export type UnasClosingResult = OneOffResult
export type UnasClosingDeps = OneOffDeps

export const unasClosingReady = (env: NodeJS.ProcessEnv = process.env): UnasClosingResult => oneOffReady(SPEC, env)

export const notifyUnasClosing = (
  deps: UnasClosingDeps,
  input: UnasClosingInput,
  env: NodeJS.ProcessEnv = process.env
): Promise<UnasClosingResult> =>
  sendOneOff(
    SPEC,
    deps,
    {
      unas_id: input.unas_id,
      to: input.to,
      // the UNAS has no language per customer: Hungarian, like the old shop
      request: () =>
        renderRequest("unas-closing", {
          customer_name: input.name,
          order_created_at: null,
          locale: "hu",
          order_view_url: null,
          new_shop_url: storefrontPageUrl(env, "hu", "")!,
          forgot_password_url: storefrontPageUrl(env, "hu", FORGOT_PASSWORD_PATH)!,
          closes_at: input.closes_at,
        }),
    },
    env
  )
