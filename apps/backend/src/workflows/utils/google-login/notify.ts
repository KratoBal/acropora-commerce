import { createHash } from "node:crypto";

import type { Logger, MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

import { deliverShopMail } from "../webshop-mail/deliver";
import { storefrontPageUrl } from "../webshop-mail/order-view-url";
import {
  webshopMailEnglish,
  webshopMailRenderer,
} from "../webshop-mail/os-mail-render";
import type { MailRenderFacts } from "../webshop-mail/outbox-delivery";
import type { MailToSend } from "../webshop-mail/prepare";
import { operationsOrSkip } from "../webshop-mail/send";
import type { GoogleLoginLocale } from "./complete";
import { LINK_TOKEN_MINUTES } from "./link-token";

/**
 * THE TWO MAILS OF A GOOGLE SIGN-IN (card 28d69de0, slice 3): the confirmation link to a non-gmail address, and the notice that a Google
 * sign-in was tied to the account.
 *
 * THE OS RENDERS THEM AND NOTHING ELSE DOES (Balázs, 2026-10-05: the OS renders, the shop sends, no built-in fallback mail): the shop sends
 * the link and its lifetime, or whether a password was removed and where a new one is set; the texts are the OS's `WEBSHOP_GOOGLE_LINK_CONFIRM`
 * and `WEBSHOP_GOOGLE_LINKED` (and their English twins), editable in Levélsablonok. NO SWITCH OF THEIR OWN: they belong to Google sign-in, which
 * has its own (`ACROPORA_GOOGLE_LOGIN`), and the sign-in must not be on without them.
 *
 * NEITHER EVER THROWS, AND NEITHER LOGS THE ADDRESS OR THE TOKEN: a mail that cannot go does not undo the sign-in. The outbox keeps the facts
 * until the mail is sent, the token with them (as the password reset's): a reader of the shop's database could tie a Google sign-in with it
 * for thirty minutes, which the same reader could also write directly.
 */
export const GOOGLE_LINK_CONFIRM_PATH = "auth/google/megerosites";
/** The storefront's "Elfelejtett jelszó" page: where a new password is set after the old one was removed. */
export const PASSWORD_FORGOT_PATH = "elfelejtett-jelszo";

type MailReason =
  "mail_off" | "os_renderer_off" | "no_storefront_url" | "queued" | "failed";
export type GoogleMailResult =
  { sent: true } | { sent: false; reason: MailReason };

const tokenKey = (token: string) =>
  createHash("sha256").update(token).digest("hex").slice(0, 16);

/** The mail's language: the request's, when the English mails are on; Hungarian otherwise (like every other shop mail). */
const mailLocale = (
  env: NodeJS.ProcessEnv,
  locale: GoogleLoginLocale,
): GoogleLoginLocale =>
  webshopMailEnglish(env) && locale === "en" ? "en" : "hu";

const send = async (
  container: MedusaContainer,
  input: {
    customer_id: string;
    to: string;
    name: string | null;
    locale: GoogleLoginLocale;
    path: string;
    key: string;
    render: (page: string) => MailRenderFacts;
  },
  env: NodeJS.ProcessEnv,
): Promise<GoogleMailResult> => {
  if (!operationsOrSkip(env)) return { sent: false, reason: "mail_off" };
  if (webshopMailRenderer(env) !== "os")
    return { sent: false, reason: "os_renderer_off" };
  const page = storefrontPageUrl(env, input.locale, input.path);
  if (!page) return { sent: false, reason: "no_storefront_url" };
  const render = input.render(page);
  const mail: MailToSend & { render: MailRenderFacts } = {
    to: input.to,
    template: render.template as MailToSend["template"],
    idempotency_key: input.key,
    resource_id: input.customer_id,
    // never sent as it is: the OS renders the text, and the renderer is checked above
    content: { subject: "", text: "", html: "" },
    render,
    common: {
      customer_name: input.name,
      order_created_at: null,
      locale: input.locale,
      order_view_url: null,
    },
  };
  const delivery = await deliverShopMail(container, mail, env);
  return delivery.sent ? { sent: true } : { sent: false, reason: "queued" };
};

/**
 * THE NOTICE OF THE TIE ("a fiókodhoz Google-belépés kapcsolódott"; acrobot 2026-12-14 08:01 UTC: it also says how a new password comes
 * when the old, never-verified one was removed). One notice per tie: the key carries the Google identity.
 */
export const notifyGoogleLinked = async (
  container: MedusaContainer,
  input: {
    authIdentityId: string;
    customer_id: string;
    email: string;
    name: string | null;
    password_removed: boolean;
    locale: GoogleLoginLocale;
  },
  env: NodeJS.ProcessEnv = process.env,
): Promise<GoogleMailResult> => {
  try {
    const locale = mailLocale(env, input.locale);
    return await send(
      container,
      {
        customer_id: input.customer_id,
        to: input.email,
        name: input.name,
        locale,
        path: PASSWORD_FORGOT_PATH,
        key: `google-linked:${input.customer_id}:${input.authIdentityId}`,
        render: (page) => ({
          template: "google-linked",
          facts: {
            password_removed: input.password_removed,
            password_url: page,
          },
        }),
      },
      env,
    );
  } catch (error) {
    logWarn(
      container,
      `google sign-in tied to customer ${input.customer_id}: the notice was not sent`,
      error,
    );
    return { sent: false, reason: "failed" };
  }
};

/**
 * THE CONFIRMATION LINK TO THE ADDRESS ITSELF (for a Google address the shop cannot take as proof of a mailbox). `true` when the mail was
 * handed over (sent, or waiting in the outbox for the OS), so the storefront says "if the mail arrives..."; `false` when it cannot go at all
 * (`confirmation_unavailable`: the storefront sends the visitor to the password sign-in). Every token is a new mail; the same one never goes twice.
 */
export const notifyGoogleLinkConfirmation = async (
  container: MedusaContainer,
  input: {
    customer_id: string;
    email: string;
    name: string | null;
    token: string;
    locale: GoogleLoginLocale;
  },
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> => {
  try {
    const locale = mailLocale(env, input.locale);
    const result = await send(
      container,
      {
        customer_id: input.customer_id,
        to: input.email,
        name: input.name,
        locale,
        path: GOOGLE_LINK_CONFIRM_PATH,
        key: `google-link-confirm:${input.customer_id}:${tokenKey(input.token)}`,
        render: (page) => ({
          template: "google-link-confirm",
          facts: {
            confirm_url: `${page}?token=${encodeURIComponent(input.token)}`,
            valid_minutes: LINK_TOKEN_MINUTES,
          },
        }),
      },
      env,
    );
    return result.sent || result.reason === "queued";
  } catch (error) {
    logWarn(
      container,
      `google sign-in for customer ${input.customer_id}: the confirmation mail was not sent`,
      error,
    );
    return false;
  }
};

/** The customer id and the error kind only: no address, no token. */
const logWarn = (
  container: MedusaContainer,
  message: string,
  error: unknown,
) => {
  try {
    container
      .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      .warn(`${message} (${(error as Error)?.name ?? "error"})`);
  } catch {
    // a log that cannot be written changes nothing
  }
};
