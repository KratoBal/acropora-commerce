import { renderRequest } from "./facts"
import { storefrontPageUrl } from "./order-view-url"
import { FORGOT_PASSWORD_PATH } from "./unas-closing-mail"
import { type OneOffDeps, type OneOffResult, type OneOffSpec, oneOffReady, sendOneOff } from "./unas-one-off-mail"

/**
 * THE PASSWORD SETUP MAIL (Balázs, 2026-12-13: before the UNAS is terminated, to whoever has not signed in). The OS renders it
 * (template `unas-password-setup`; an OS without it answers 422 and nothing goes out; the text is Balázs's or Luca's to approve). No
 * reset token (see `unas-lazy-password/password-setup.ts`): the link is the forgot-password page.
 *
 * Behind its own switch, `ACROPORA_UNAS_PASSWORD_SETUP_MAIL=on`, and Brevo's key plus a verified sender
 * (`ACROPORA_UNAS_PASSWORD_SETUP_SENDER`).
 */
export const UNAS_PASSWORD_SETUP_MAIL_ENV = "ACROPORA_UNAS_PASSWORD_SETUP_MAIL"
export const UNAS_PASSWORD_SETUP_SENDER_ENV = "ACROPORA_UNAS_PASSWORD_SETUP_SENDER"

const SPEC: OneOffSpec = {
  template: "unas-password-setup",
  label: "unas password setup mail",
  switchEnv: UNAS_PASSWORD_SETUP_MAIL_ENV,
  senderEnv: UNAS_PASSWORD_SETUP_SENDER_ENV,
}

export type UnasPasswordSetupInput = { unas_id: string; to: string; name: string | null }

export const unasPasswordSetupReady = (env: NodeJS.ProcessEnv = process.env): OneOffResult => oneOffReady(SPEC, env)

export const notifyUnasPasswordSetup = (
  deps: OneOffDeps,
  input: UnasPasswordSetupInput,
  env: NodeJS.ProcessEnv = process.env
): Promise<OneOffResult> =>
  sendOneOff(
    SPEC,
    deps,
    {
      unas_id: input.unas_id,
      to: input.to,
      request: () =>
        renderRequest("unas-password-setup", {
          customer_name: input.name,
          order_created_at: null,
          locale: "hu",
          order_view_url: null,
          new_shop_url: storefrontPageUrl(env, "hu", "")!,
          forgot_password_url: storefrontPageUrl(env, "hu", FORGOT_PASSWORD_PATH)!,
        }),
    },
    env
  )
