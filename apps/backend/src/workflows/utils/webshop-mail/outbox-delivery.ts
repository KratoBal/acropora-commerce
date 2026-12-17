import type { LegalUrls } from "./legal-links"
import {
  WEBSHOP_MAIL_FACTS_VERSION,
  type WebshopMailFactsOf,
  type WebshopMailRenderRequest,
  type WebshopMailTemplate,
} from "./facts"
import type { OrderLocale } from "../order-locale"
import type { OsRenderResult } from "./os-mail-render"
import { afterFailure, needsAlert } from "./outbox-policy"
import type { MailToSend } from "./prepare"

/**
 * THE SHOP'S MAIL THROUGH THE OS (Levélsablonok; Balázs, 2026-10-05 20:11
 * UTC): with the switch on `os`, every mail goes into the outbox, is rendered
 * by the OS and only then handed to the notification module. There is no
 * built-in fallback: a mail the OS cannot render now waits and is tried
 * again (`outbox-policy.ts`); with the switch off, the built-in text goes, as
 * before.
 */

/** What a builder gives besides its text: the facts the OS renders from, without the common two. */
export type MailRenderFacts = {
  [T in WebshopMailTemplate]: {
    template: T
    facts: Omit<WebshopMailFactsOf[T], "customer_name" | "order_created_at" | "locale" | "order_view_url" | "legal_urls">
  }
}[WebshopMailTemplate]

/** The facts every template carries on top; from the order, unless the mail brings its own (`MailToSend.common`). */
export type MailCommonFacts = {
  customer_name: string | null
  order_created_at: string | null
  locale: OrderLocale
  order_view_url: string | null
  /** The ASZF and privacy-notice pages' addresses behind the Fogyasztóbarát switch (`legal-links.ts`); optional like the facts. */
  legal_urls?: LegalUrls | null
}

export type OutboxRow = {
  id: string
  template: string
  facts: Record<string, unknown>
  facts_version: number
  to: string
  resource_id: string
  idempotency_key: string
  trigger_type: string | null
  attempts: number
  created_at: Date | string
  sent_at: Date | string | null
  failure_kind: string | null
  alerted_at: Date | string | null
}

export type OutboxOperations = {
  findByKey(idempotencyKey: string): Promise<OutboxRow | null>
  create(row: Omit<OutboxRow, "id" | "created_at" | "sent_at" | "failure_kind" | "alerted_at">): Promise<OutboxRow>
  update(
    id: string,
    changes: Partial<Omit<OutboxRow, "id">> & {
      next_attempt_at?: Date | null
      last_error?: string | null
      /** the claim is cleared by the same write that records the attempt's result */
      claimed_until?: Date | null
    }
  ): Promise<void>
  /** The facts every template carries, from the order (`resource_id`): the name, the time, the language. */
  loadCommon(resourceId: string): Promise<MailCommonFacts>
  /** THE ATTEMPT'S CLAIM on the row, one conditional statement (card 25590f0f): `true` when this call took it, `false` when the row has gone out, was discarded, is gone, or another attempt holds it. */
  claim(id: string): Promise<boolean>
  /** The row as it stands NOW (null: gone): to say WHY a claim was refused (sent, discarded, gone, or held by another attempt). */
  stateOf(id: string): Promise<{ sent_at: Date | string | null; discarded_at: Date | string | null } | null>
  render(request: WebshopMailRenderRequest): Promise<OsRenderResult>
  /** The rendered mail to the notification module, under the mail's own key. */
  send(mail: MailToSend): Promise<void>
  now(): Date
}

/**
 * What the caller learns: sent, or waiting in the outbox. `queued` is not a
 * failure: the mail will go when the OS renders it, or be reported.
 */
export type DeliveryResult = { sent: true } | { sent: false; queued: true; reason: string } | { sent: false; skipped: true; reason: string }

const requestOf = (row: OutboxRow): WebshopMailRenderRequest =>
  ({
    template: row.template,
    facts_version: row.facts_version,
    facts: row.facts,
  }) as WebshopMailRenderRequest

/**
 * WHY A CLAIM WAS REFUSED, read again just now (card 25590f0f). Gone out meanwhile counts as sent; discarded is not sent; held by
 * another attempt (the job's pass and the checkout's first try, or two instances) is left to that attempt.
 */
const whyNotClaimed = async (id: string, ops: OutboxOperations): Promise<DeliveryResult> => {
  const state = await ops.stateOf(id)
  if (!state) return { sent: false, queued: true, reason: "A levél sora már nincs meg, ezért nem megy el." }
  if (state.sent_at) return { sent: true }
  if (state.discarded_at) return { sent: false, queued: true, reason: "A levelet közben elvetették, ezért nem megy el." }
  return { sent: false, queued: true, reason: "A levelet most egy másik próba küldi." }
}

/**
 * One try of one row: rendered and sent, or its failure recorded. THE ROW IS CLAIMED FIRST, in one conditional statement
 * (`claimUnsentMail`): only an unsent, undiscarded row nobody else holds is taken, and while the claim runs a colleague's discard is
 * refused, so a mail cannot be discarded between the check and the send (card 25590f0f, the window #932 left open). Every write that ends
 * the attempt clears the claim; a crashed attempt leaves it to run out.
 */
export const attemptOutboxRow = async (row: OutboxRow, ops: OutboxOperations): Promise<DeliveryResult> => {
  const attempts = row.attempts + 1
  if (!(await ops.claim(row.id))) return whyNotClaimed(row.id, ops)
  /*
    THE CLAIM IS LET GO WHEN THE ATTEMPT THROWS BEFORE THE MAIL WENT OUT (barracuda's note on #935: an exception left the row held for the
    whole claim, 5 minutes, neither tried again nor discardable). The release is best effort (if the database is the thing that failed it
    fails too, and the claim then runs out as before) and it never hides the original error: the caller still gets the exception. It is NOT
    done once the send has succeeded: from then on the mail is out, so the row stays held (no discard, no second attempt) only for the
    claim's own length, 5 minutes. WHAT THIS DOES NOT PROMISE (barracuda's note on #936): if the write of `sent_at` keeps failing, the claim
    runs out after those 5 minutes and the job takes the row again and sends it again. From there on a second mail is stopped by the
    notification module's own idempotency key (`idempotency_key`), not by this claim: the risk is the one there was before the claim.
  */
  const release = async () => {
    try {
      await ops.update(row.id, { claimed_until: null })
    } catch {
      // the claim runs out on its own
    }
  }
  const settleFailure = async (changes: Parameters<OutboxOperations["update"]>[1]) => {
    try {
      await ops.update(row.id, changes)
    } catch (error) {
      await release()
      throw error
    }
  }
  let rendered: Awaited<ReturnType<OutboxOperations["render"]>>
  try {
    rendered = await ops.render(requestOf(row))
  } catch (error) {
    await release()
    throw error
  }
  if (!rendered.ok) {
    const next = afterFailure(rendered, attempts, ops.now())
    await settleFailure({
      attempts,
      next_attempt_at: next.next_attempt_at,
      failure_kind: next.failure_kind,
      last_error: rendered.message,
      claimed_until: null,
    })
    return { sent: false, queued: true, reason: rendered.message }
  }
  try {
    await ops.send({
      to: row.to,
      template: row.template as MailToSend["template"],
      trigger: row.trigger_type ?? undefined,
      idempotency_key: row.idempotency_key,
      resource_id: row.resource_id,
      content: {
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      },
    })
  } catch (error) {
    // the mail provider failed: Medusa keeps the key open after a failure,
    // so the same mail is tried again on the transient cadence
    const message = `A levél küldése nem sikerült: ${error instanceof Error ? error.message : String(error)}`
    const next = afterFailure({ kind: "transient", message }, attempts, ops.now())
    await settleFailure({
      attempts,
      next_attempt_at: next.next_attempt_at,
      failure_kind: next.failure_kind,
      last_error: message,
      claimed_until: null,
    })
    return { sent: false, queued: true, reason: message }
  }
  await ops.update(row.id, {
    attempts,
    sent_at: ops.now(),
    next_attempt_at: null,
    failure_kind: null,
    last_error: null,
    claimed_until: null,
  })
  return { sent: true }
}

/**
 * A NEW MAIL INTO THE OUTBOX, AND ITS FIRST TRY AT ONCE. One row per mail (its
 * idempotency key): a mail already sent is not sent again, one already
 * waiting is tried again now instead of getting a second row.
 */
export const deliverThroughOutbox = async (
  mail: MailToSend & { render: MailRenderFacts },
  ops: OutboxOperations
): Promise<DeliveryResult> => {
  const existing = await ops.findByKey(mail.idempotency_key)
  if (existing?.sent_at) return { sent: true }
  const row =
    existing ??
    (await ops.create({
      template: mail.render.template,
      facts: {
        ...(mail.common ?? (await ops.loadCommon(mail.resource_id))),
        ...mail.render.facts,
      },
      facts_version: WEBSHOP_MAIL_FACTS_VERSION,
      to: mail.to,
      resource_id: mail.resource_id,
      idempotency_key: mail.idempotency_key,
      trigger_type: mail.trigger ?? null,
      attempts: 0,
    }))
  return attemptOutboxRow(row, ops)
}

/** The retry job's pass: every due row tried once, every newly stuck row reported once. */
export const runOutbox = async (
  ops: OutboxOperations & {
    due(now: Date): Promise<OutboxRow[]>
    unsentToReport(now: Date): Promise<OutboxRow[]>
    report(row: OutboxRow): void
  }
): Promise<{ tried: number; sent: number; reported: number }> => {
  const now = ops.now()
  let sent = 0
  const due = await ops.due(now)
  for (const row of due) {
    const result = await attemptOutboxRow(row, ops).catch((error: unknown) => {
      ops.report({
        ...row,
        failure_kind: `error: ${error instanceof Error ? error.message : String(error)}`,
      })
      return { sent: false } as const
    })
    if (result.sent) sent++
  }
  let reported = 0
  for (const row of await ops.unsentToReport(now)) {
    if (!needsAlert(row, ops.now())) continue
    await ops.update(row.id, { alerted_at: ops.now() })
    ops.report(row)
    reported++
  }
  return { tried: due.length, sent, reported }
}
