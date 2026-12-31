import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { WEBSHOP_MAIL_OUTBOX_MODULE } from "../../../modules/webshop-mail-outbox"
import { orderLocaleOf } from "../order-locale"
import { legalUrls } from "./legal-links"
import { orderViewUrl } from "./order-view-url"
import { customerNameOf } from "./facts"
import { osMailRenderConfig, renderWithOs, webshopMailEnglish, webshopMailRenderer } from "./os-mail-render"
import {
  type DeliveryResult,
  type MailRenderFacts,
  type OutboxOperations,
  type OutboxRow,
  deliverThroughOutbox,
  runOutbox,
} from "./outbox-delivery"
import { mailEventEnabledForTemplate, mailEventOfTemplate } from "./events"
import { unsentNewsletterConfirmations } from "./newsletter-unsent"
import { isStuck, passwordResetLinkSpent } from "./outbox-policy"
import type { MailToSend } from "./prepare"
import { sendShopMail } from "./send"

type OutboxService = {
  listWebshopMailOutboxes(filters: Record<string, unknown>, config?: Record<string, unknown>): Promise<OutboxRow[]>
  createWebshopMailOutboxes(data: Record<string, unknown>): Promise<OutboxRow>
  updateWebshopMailOutboxes(data: Record<string, unknown>): Promise<unknown>
  /** One conditional statement (`modules/webshop-mail-outbox/discard.ts`): true when THIS call discarded the unsent, undiscarded, unclaimed mail. */
  discardUnsentWebshopMail(id: string, by: string, now: Date): Promise<boolean>
  /** One conditional statement (`modules/webshop-mail-outbox/claim.ts`): true when THIS call took the unsent, undiscarded, unclaimed mail for an attempt. */
  claimUnsentWebshopMail(id: string): Promise<boolean>
}

/** The Medusa side of the outbox (`outbox-delivery.ts`). */
export const outboxOperations = (
  container: MedusaContainer,
  env: NodeJS.ProcessEnv = process.env
): OutboxOperations => {
  const outbox = () => container.resolve<OutboxService>(WEBSHOP_MAIL_OUTBOX_MODULE)
  return {
    findByKey: async (key) => (await outbox().listWebshopMailOutboxes({ idempotency_key: key }))[0] ?? null,
    create: (row) => outbox().createWebshopMailOutboxes(row),
    update: async (id, changes) => {
      await outbox().updateWebshopMailOutboxes({ id, ...changes })
    },
    claim: (id) => outbox().claimUnsentWebshopMail(id),
    stateOf: async (id) => {
      const row = (await outbox().listWebshopMailOutboxes({ id }))[0] as
        | (OutboxRow & { discarded_at?: Date | string | null })
        | undefined
      return row ? { sent_at: row.sent_at, discarded_at: row.discarded_at ?? null } : null
    },
    loadCommon: async (orderId) => {
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const { data } = await query.graph({
        entity: "order",
        filters: { id: orderId },
        fields: ["created_at", "metadata", "billing_address.first_name", "billing_address.last_name"],
      })
      const order = data?.[0] as
        | {
            created_at?: Date | string
            metadata?: Record<string, unknown> | null
            billing_address?: { first_name?: string; last_name?: string }
          }
        | undefined
      // the language the customer ordered in; an order without it is Hungarian, and with the
      // English switch off every mail is asked for in Hungarian
      const locale = webshopMailEnglish(env) ? orderLocaleOf(order?.metadata) : "hu"
      return {
        customer_name: customerNameOf(order?.billing_address, locale),
        order_created_at: order?.created_at ? new Date(order.created_at).toISOString() : null,
        locale,
        // the address of the guest order page in that language (null without the storefront's https address)
        order_view_url: orderViewUrl(env, locale),
        // the ASZF and privacy-notice pages in that language, behind the Fogyasztóbarát switch; the key is absent otherwise,
        // so with the switch off the request to the OS is byte for byte what it was
        ...(legalUrls(env, locale) ? { legal_urls: legalUrls(env, locale) } : {}),
      }
    },
    render: (request) => renderWithOs(request, osMailRenderConfig(env)),
    send: async (mail) => {
      await sendShopMail(container, mail, env)
    },
    now: () => new Date(),
  }
}

/**
 * EVERY SHOP MAIL GOES HERE (Levélsablonok). With the switch off (the
 * default), the built-in text is sent exactly as before. With
 * ACROPORA_WEBSHOP_MAIL_RENDERER=os, the mail goes through the outbox and the
 * OS renders it; if the OS cannot now, the mail waits (`queued`), and the
 * caller says so instead of reporting a failure.
 */
export const deliverShopMail = async (
  container: MedusaContainer,
  mail: MailToSend,
  env: NodeJS.ProcessEnv = process.env
): Promise<DeliveryResult> => {
  // THE EVENT'S SWITCH (card cdb171a9): an event the owner switched off sends nothing and leaves no outbox row (nothing to retry later)
  if (!(await mailEventEnabledForTemplate(container, mail.template, env)))
    return { sent: false, skipped: true, reason: `A(z) ${mailEventOfTemplate(mail.template)?.label ?? mail.template} levele ki van kapcsolva a beállításokban, ezért nem megy el.` }
  if (webshopMailRenderer(env) !== "os" || !mail.render) {
    await sendShopMail(container, mail, env)
    return { sent: true }
  }
  return deliverThroughOutbox(mail as MailToSend & { render: MailRenderFacts }, outboxOperations(container, env))
}

/** A row's order number, wherever its template keeps it (for the OS's list). */
export const displayIdOf = (facts: Record<string, unknown>): string | number | null => {
  const pick = (value: unknown) => {
    const id = (value as { display_id?: unknown } | null | undefined)?.display_id
    return typeof id === "string" || typeof id === "number" ? id : null
  }
  return (
    // a template that carries the number at the top (the problem report acknowledgement)
    pick(facts) ??
    pick(facts.order) ??
    pick(facts.shipped) ??
    pick(facts.refund) ??
    pick(Array.isArray(facts.orders) ? facts.orders[0] : null)
  )
}

/**
 * Unsent rows, oldest first (the outbox is small: a mail leaves within minutes). A DISCARDED mail (card ab9a3cff) is not unsent: it is
 * never retried, never reported and never listed again, so every reader of this (the job's pass, its report, the OS's list) skips it.
 */
const unsent = (container: MedusaContainer) =>
  container
    .resolve<OutboxService>(WEBSHOP_MAIL_OUTBOX_MODULE)
    .listWebshopMailOutboxes({ sent_at: null, discarded_at: null }, { order: { created_at: "ASC" }, take: 1000 })

/** The retry job's pass (`jobs/webshop-mail-outbox.ts`). */
export const runWebshopMailOutbox = async (container: MedusaContainer, env: NodeJS.ProcessEnv = process.env) => {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const ops = outboxOperations(container, env)
  return runOutbox({
    ...ops,
    // due: a transient failure whose time came, or a row whose first try never finished
    due: async (now) => {
      const dueRows = (await unsent(container)).filter((row) => {
        const next = (row as OutboxRow & { next_attempt_at?: Date | string | null }).next_attempt_at
        if (row.failure_kind === "transient") return !!next && new Date(next).getTime() <= now.getTime()
        return row.failure_kind === null && now.getTime() - new Date(row.created_at).getTime() >= 2 * 60 * 1000
      })
      /*
        A MAIL WHOSE EVENT THE OWNER SWITCHED OFF IN THE MEANTIME IS CLOSED, NOT JUST SKIPPED (barracuda #1141, note 1): a row left in the queue would go out all at
        once, days later, when the owner turns the event on again (a stale status mail among them). Each such row that was due is discarded with the reason
        `event_off` (the OS's list shows it as discarded); a row that is not due yet is closed on its own pass.
      */
      const enabled = new Map<string, boolean>()
      const keep: typeof dueRows = []
      for (const row of dueRows) {
        // a reset link that would arrive dead is not sent: the customer asks for a new one, and the log says that this one did not go
        if (passwordResetLinkSpent(row, now)) {
          const closed = await container
            .resolve<OutboxService>(WEBSHOP_MAIL_OUTBOX_MODULE)
            .discardUnsentWebshopMail(row.id, "link_expired", now)
          if (closed)
            logger.warn(
              `webshop mail outbox: ${row.template} (${row.id}) for ${row.resource_id} was NOT sent: its link ran out while the mail waited (${(row as OutboxRow & { last_error?: string | null }).last_error ?? "no answer yet"})`
            )
          continue
        }
        if (!enabled.has(row.template))
          enabled.set(row.template, await mailEventEnabledForTemplate(container, row.template as MailToSend["template"], env))
        if (enabled.get(row.template)) keep.push(row)
        else {
          const closed = await container
            .resolve<OutboxService>(WEBSHOP_MAIL_OUTBOX_MODULE)
            .discardUnsentWebshopMail(row.id, "event_off", now)
          if (closed) logger.info(`webshop mail outbox: ${row.template} (${row.id}) closed: its event is switched off`)
        }
      }
      return keep
    },
    unsentToReport: async () => (await unsent(container)).filter((row) => !row.alerted_at),
    report: (row) =>
      logger.warn(
        `Webshop mail ${row.template} for order ${row.resource_id} is not sent (${row.failure_kind ?? "waiting"}): ${
          (row as OutboxRow & { last_error?: string | null }).last_error ?? "no answer from the OS yet"
        }`
      ),
  })
}

export type StuckMail = {
  id: string
  template: string
  display_id: string | number | null
  resource_id: string
  to: string
  attempts: number
  failure_kind: string | null
  last_error: string | null
  created_at: string
  next_attempt_at: string | null
  alerted_at: string | null
}

const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : null)

const stuckMailOf = (row: OutboxRow): StuckMail => {
  const extra = row as OutboxRow & {
    last_error?: string | null
    next_attempt_at?: Date | string | null
  }
  return {
    id: row.id,
    template: row.template,
    display_id: displayIdOf(row.facts),
    resource_id: row.resource_id,
    to: row.to,
    attempts: row.attempts,
    failure_kind: row.failure_kind,
    last_error: extra.last_error ?? null,
    created_at: iso(row.created_at)!,
    next_attempt_at: iso(extra.next_attempt_at),
    alerted_at: iso(row.alerted_at),
  }
}

/**
 * THE MAILS THAT DID NOT GO (Balázs: reported in the OS and to acrobot): a
 * permanent or config failure, or an hour unsent. Newest first, paged.
 */
export const stuckWebshopMails = async (
  container: MedusaContainer,
  page: { limit: number; offset: number },
  now: Date = new Date()
): Promise<{ items: StuckMail[]; count: number }> => {
  const stuck = (await unsent(container)).filter((row) => isStuck(row, now)).reverse().map(stuckMailOf)
  // the newsletter confirmations that never reached the outbox (switch off, mail off, ...): newest first, merged by time
  const skipped = await unsentNewsletterConfirmations(container, now)
  const all = skipped.items.length
    ? [...stuck, ...skipped.items].sort((a, b) => b.created_at.localeCompare(a.created_at))
    : stuck
  return {
    // the count is the true one even when the newsletter rows listed one by one were capped
    count: stuck.length + skipped.total,
    items: all.slice(page.offset, page.offset + page.limit),
  }
}

/**
 * ONE STUCK MAIL BACK IN LINE (nautilus 26563: the button beside the error on
 * the OS's Levélsablonok page, after the template is mended). The row becomes
 * due now, as a transient one, and may be reported again if it sticks; the
 * job's next pass (within two minutes) renders and sends it.
 */
export const requeueWebshopMail = async (
  container: MedusaContainer,
  id: string,
  now: Date = new Date()
): Promise<{ status: "not_found" } | { status: "sent" } | { status: "link_expired" } | { status: "requeued"; item: StuckMail }> => {
  const outbox = container.resolve<OutboxService>(WEBSHOP_MAIL_OUTBOX_MODULE)
  const row = (await outbox.listWebshopMailOutboxes({ id }))[0]
  if (!row) return { status: "not_found" }
  if (row.sent_at) return { status: "sent" }
  // the job would close it at once: the colleague is told instead
  if (passwordResetLinkSpent(row, now)) return { status: "link_expired" }
  const changes = {
    failure_kind: "transient",
    next_attempt_at: now,
    alerted_at: null,
  }
  await outbox.updateWebshopMailOutboxes({ id, ...changes })
  return {
    status: "requeued",
    item: stuckMailOf({ ...row, ...changes } as OutboxRow),
  }
}

/**
 * ONE STUCK MAIL THROWN AWAY (card ab9a3cff: the OS's "Elvetés" button, after a confirmation). The mail is never sent and no
 * longer listed: `discarded_at` and `discarded_by` (the colleague the OS names) are written on the row, which stays as the history of
 * what was held back, and the next attempt is cleared so the job never picks it up. A mail that has gone out cannot be discarded, and
 * a discarded one is not discarded twice (the first colleague stays on the row): the write is one conditional statement
 * (`discardUnsentMail`), so this holds against a concurrent send or discard too, not only against the read above. A mail the outbox job
 * holds right now (its claim, `claimUnsentMail`) is not discarded either: `in_flight`, and the colleague can try again in a minute.
 */
export const discardWebshopMail = async (
  container: MedusaContainer,
  id: string,
  by: string,
  now: Date = new Date()
): Promise<
  { status: "not_found" } | { status: "sent" } | { status: "discarded_already" } | { status: "in_flight" } | { status: "discarded"; item: StuckMail }
> => {
  const outbox = container.resolve<OutboxService>(WEBSHOP_MAIL_OUTBOX_MODULE)
  const row = (await outbox.listWebshopMailOutboxes({ id }))[0] as (OutboxRow & { discarded_at?: Date | string | null }) | undefined
  if (!row) return { status: "not_found" }
  if (row.sent_at) return { status: "sent" }
  if (row.discarded_at) return { status: "discarded_already" }
  const changes = { discarded_at: now, discarded_by: by, next_attempt_at: null }
  // ONE conditional statement, not a read and then a write: between the read above and this write the mail may have gone out, or a
  // second colleague may have discarded it first (barracuda's note on #930); then nothing is written and the row is read again to say why
  if (!(await outbox.discardUnsentWebshopMail(id, by, now))) {
    const current = (await outbox.listWebshopMailOutboxes({ id }))[0] as
      | (OutboxRow & { discarded_at?: Date | string | null })
      | undefined
    if (!current) return { status: "not_found" }
    if (current.sent_at) return { status: "sent" }
    // unsent and not discarded, yet nothing was written: the outbox job holds it (it is going out now, card 25590f0f)
    return current.discarded_at ? { status: "discarded_already" } : { status: "in_flight" }
  }
  container
    .resolve<{ info: (message: string) => void }>(ContainerRegistrationKeys.LOGGER)
    .info(`Webshop mail ${row.template} for order ${row.resource_id} (${id}) discarded by ${by}.`)
  return { status: "discarded", item: stuckMailOf({ ...row, ...changes } as unknown as OutboxRow) }
}

