import type { MedusaContainer } from "@medusajs/framework/types"

import { NEWSLETTER_MODULE } from "../../modules/newsletter"
import type NewsletterModuleService from "../../modules/newsletter/service"
import { brevoWebhookSurge } from "./brevo-newsletter-webhook"
import { WEBSHOP_MAIL_OUTBOX_MODULE } from "../../modules/webshop-mail-outbox"
import { NEWSLETTER_CONFIRM_PATH, newsletterConfirmMailOn } from "./webshop-mail/newsletter-confirm-mail"
import { storefrontPageUrl } from "./webshop-mail/order-view-url"
import { webshopMailRenderer } from "./webshop-mail/os-mail-render"
import { operationsOrSkip } from "./webshop-mail/send"

/**
 * WHAT BECAME OF THE NEWSLETTER'S CONFIRMATION MAILS, read straight (task hirlevel-diagnose-20261124). The OS list of mails that did not
 * go (`newsletter-unsent.ts`) shows only the not-sent reasons and swallows a failed read, so on the test shop 2026-11-24 an EMPTY list
 * proved nothing: four sign-ups got no mail, no notification and no outbox row, and the list said nothing. This read does not filter and
 * does not swallow: the last sign-ups with the result the row kept (or its ABSENCE: `null` is itself the answer), the newsletter's rows
 * in the mail outbox with what became of them, and the four preconditions the sender checks, as true or false, from THE PROCESS THAT
 * ANSWERS (the one that handles the sign-up), so a switch that exists on the worker and not on the server shows.
 *
 * NO SECRET AND NO FULL ADDRESS: the address is masked (first letter and the domain), also inside an outbox row's `last_error` (a provider's
 * message may carry the recipient), no token or hash is returned, and the environment is reported as booleans, never as values.
 * THE PRECONDITIONS ARE THE SERVER PROCESS'S: the sign-up route runs there and decides there; if the sending ever moves to the worker, this
 * read measures the wrong process. Read only; a failed read is the answer (it propagates as an error, which is the point).
 */
export type NewsletterDiagnostics = {
  generated_at: string
  preconditions: { switch_on: boolean; mail_on: boolean; renderer_os: boolean; storefront_https_url: boolean }
  sign_ups: {
    id: string
    email: string
    status: string
    created_at: string | null
    confirmation_sent_at: string | null
    confirmation_mail_result: string | null
    confirmation_mail_result_at: string | null
  }[]
  /**
   * THE BREVO COPY (card 33d257e5, S1): whether it can run (the switch and the two values, as booleans), how many subscribers wait to
   * be sent, how many gave up (dead), and the kinds of the last failures. Counts and codes only: no address, no key.
   */
  brevo_sync: {
    switch_on: boolean
    key_present: boolean
    list_id_present: boolean
    waiting: number
    dead: number
    failure_kinds: Record<string, number>
  }
  /**
   * BREVO'S LEAVING WEBHOOK (S2): whether it is on (a secret of at least 32 characters, as a boolean), the Brevo leavings of the last
   * hour against the stop's limit, and whether the stop holds now (barracuda on #1089: the stop must be visible, not only in a log).
   */
  brevo_webhook: { secret_present: boolean; leavings_last_hour: number; surge_limit: number; stopped: boolean }
  outbox: {
    id: string
    resource_id: string
    created_at: string | null
    sent_at: string | null
    attempts: number | null
    failure_kind: string | null
    last_error: string | null
    next_attempt_at: string | null
  }[]
}

const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : null)

/**
 * An error text with every address in it masked: a provider's message (the Gmail API) may carry the recipient's full address, so the
 * `last_error` of an outbox row goes through this, and the "no full address" promise holds for it too (barracuda 60990).
 */
export const maskAddressesIn = (text: string): string =>
  text.replace(/[A-Za-z0-9._%+-][A-Za-z0-9._%+'-]*@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (match) => maskAddress(match))

/** `a***@example.test`: the first letter and the domain, nothing else. */
export const maskAddress = (email: string): string => {
  const at = email.lastIndexOf("@")
  return at < 1 ? "***" : `${email[0]}***${email.slice(at)}`
}

export const newsletterDiagnostics = async (
  container: MedusaContainer,
  limit: number,
  env: NodeJS.ProcessEnv = process.env,
  now: Date = new Date()
): Promise<NewsletterDiagnostics> => {
  const newsletter = container.resolve<NewsletterModuleService>(NEWSLETTER_MODULE)
  const signUps = (await newsletter.listNewsletterSubscribers({}, { take: limit, order: { created_at: "DESC" } })) as unknown as Record<
    string,
    unknown
  >[]
  const outbox = container.resolve<{
    listWebshopMailOutboxes(filters: Record<string, unknown>, config?: Record<string, unknown>): Promise<Record<string, unknown>[]>
  }>(WEBSHOP_MAIL_OUTBOX_MODULE)
  const rows = await outbox.listWebshopMailOutboxes({ template: "newsletter-confirm" }, { take: limit, order: { created_at: "DESC" } })
  const [, waiting] = await newsletter.listAndCountNewsletterBrevoSyncs(
    { dirty_at: { $ne: null }, dead_at: null },
    { take: 1 }
  )
  const [failing, dead] = await newsletter.listAndCountNewsletterBrevoSyncs(
    { dead_at: { $ne: null } },
    { take: 500, select: ["failure_kind"] }
  )
  const [retrying] = await newsletter.listAndCountNewsletterBrevoSyncs(
    { dirty_at: { $ne: null }, dead_at: null, failure_kind: { $ne: null } },
    { take: 500, select: ["failure_kind"] }
  )
  const surge = await brevoWebhookSurge(newsletter, now)
  const failureKinds: Record<string, number> = {}
  for (const row of [...failing, ...retrying] as unknown as { failure_kind: string | null }[])
    if (row.failure_kind) failureKinds[row.failure_kind] = (failureKinds[row.failure_kind] ?? 0) + 1
  return {
    generated_at: now.toISOString(),
    preconditions: {
      switch_on: newsletterConfirmMailOn(env),
      mail_on: operationsOrSkip(env),
      renderer_os: webshopMailRenderer(env) === "os",
      storefront_https_url: !!storefrontPageUrl(env, "hu", NEWSLETTER_CONFIRM_PATH),
    },
    brevo_sync: {
      switch_on: (env.ACROPORA_BREVO_SYNC ?? "").trim() === "on",
      key_present: !!(env.BREVO_API_KEY ?? "").trim(),
      list_id_present: !!(env.BREVO_NEWSLETTER_LIST_ID ?? "").trim(),
      waiting,
      dead,
      failure_kinds: failureKinds,
    },
    brevo_webhook: {
      secret_present: (env.BREVO_WEBHOOK_SECRET ?? "").trim().length >= 32,
      leavings_last_hour: surge.leftLastHour,
      surge_limit: surge.limit,
      stopped: surge.stopped,
    },
    sign_ups: signUps.map((row) => ({
      id: String(row.id),
      email: maskAddress(String(row.email ?? "")),
      status: String(row.status),
      created_at: iso(row.created_at as Date | string | null),
      confirmation_sent_at: iso(row.confirmation_sent_at as Date | string | null),
      confirmation_mail_result: (row.confirmation_mail_result as string | null | undefined) ?? null,
      confirmation_mail_result_at: iso(row.confirmation_mail_result_at as Date | string | null),
    })),
    outbox: rows.map((row) => ({
      id: String(row.id),
      resource_id: String(row.resource_id),
      created_at: iso(row.created_at as Date | string | null),
      sent_at: iso(row.sent_at as Date | string | null),
      attempts: typeof row.attempts === "number" ? row.attempts : null,
      failure_kind: (row.failure_kind as string | null | undefined) ?? null,
      last_error: typeof row.last_error === "string" ? maskAddressesIn(row.last_error) : null,
      next_attempt_at: iso(row.next_attempt_at as Date | string | null),
    })),
  }
}
