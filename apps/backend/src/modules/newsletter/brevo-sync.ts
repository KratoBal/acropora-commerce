/**
 * THE BREVO SYNC'S STATEMENTS AND RULES (card 33d257e5, S1). Every write that two job instances or a subscriber change could race on is
 * ONE conditional statement, with the DATABASE's clock (`now()`), the way the mail outbox claims a mail (`webshop-mail-outbox/claim.ts`).
 */

/** The part of the connection these statements need: one parameterised statement (the module's transaction context). */
export type SyncKnex = {
  raw(sql: string, bindings?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>
}

/** How long an attempt holds a row: the Brevo call's own timeout (15 s) fits many times; a crashed attempt frees the row after this. */
export const BREVO_SYNC_CLAIM_SECONDS = 120

/** After this many failed attempts the row is dead until the subscriber changes again (barracuda 73993, 3). */
export const BREVO_SYNC_MAX_ATTEMPTS = 8

/** The wait before attempt n+1, in minutes: 1, 2, 4, 8, 16, then 30. */
export const brevoSyncBackoffMinutes = (attempts: number): number => Math.min(30, 2 ** Math.max(0, attempts - 1))

/**
 * A SUBSCRIBER CHANGED: its row is dirty again, in ONE statement. A new subscriber gets its row; an existing one is marked dirty with a
 * NEW `dirty_at` (so an attempt that read the old value will not clear it), and its tries start over, a dead row included: the change is
 * new information.
 *
 * CALLED TWICE, BEFORE AND AFTER THE SUBSCRIBER'S OWN WRITE (barracuda on #1087). The mark and the write are two transactions, so a job
 * run can fall between them: it sees the mark, reads the subscriber BEFORE the write is committed (the old state), sends that, and
 * cleans the row; with one mark only, the leaving would never reach Brevo, silently. The mark AFTER the write gives a new `dirty_at`,
 * so such a run either cannot clean the row, or the row is dirty again after it, and the next run sends the new state. The mark BEFORE
 * stays for a failure between the write and the second mark: the row is then dirty already, and the next run reads the committed state.
 */
export const markSubscriberForSync = async (knex: SyncKnex, subscriberId: string, id: string): Promise<void> => {
  await knex.raw(
    `insert into newsletter_brevo_sync (id, subscriber_id, dirty_at, attempts, next_attempt_at)
       values (?, ?, clock_timestamp(), 0, now())
     on conflict (subscriber_id) where deleted_at is null
     do update set dirty_at = clock_timestamp(), attempts = 0, next_attempt_at = now(), dead_at = null, failure_kind = null,
                   updated_at = now()`,
    [id, subscriberId]
  )
}

export type ClaimedSync = { id: string; subscriber_id: string; dirty_at: string; attempts: number }

/**
 * THE JOB TAKES UP TO `limit` DUE ROWS, in ONE statement: dirty, not dead, due, and not held by another attempt. Two job instances
 * running at once never take the same row: the inner select locks the candidates and skips the ones another instance has locked, and
 * the claim is written in the same statement (barracuda 73993, 2).
 */
export const claimDueSyncs = async (
  knex: SyncKnex,
  limit: number,
  seconds: number = BREVO_SYNC_CLAIM_SECONDS
): Promise<ClaimedSync[]> => {
  const claimed = await knex.raw(
    `update newsletter_brevo_sync s
        set claimed_until = now() + (? * interval '1 second'), updated_at = now()
      where s.id in (
        select id from newsletter_brevo_sync
         where deleted_at is null and dirty_at is not null and dead_at is null
           and (next_attempt_at is null or next_attempt_at <= now())
           and (claimed_until is null or claimed_until <= now())
         order by next_attempt_at nulls first
         limit ?
         for update skip locked)
      returning s.id, s.subscriber_id, s.dirty_at::text as dirty_at, s.attempts`,
    [seconds, limit]
  )
  return claimed.rows.map((row) => ({
    id: String(row.id),
    subscriber_id: String(row.subscriber_id),
    dirty_at: String(row.dirty_at),
    attempts: Number(row.attempts),
  }))
}

/**
 * A SEND THAT WENT THROUGH: the row is clean, but only if nothing changed since it was claimed (`dirty_at` still the value the attempt
 * read). A change in between keeps it dirty and due now, so the newer state goes next. The claim is released either way.
 */
export const finishSyncSent = async (
  knex: SyncKnex,
  claim: Pick<ClaimedSync, "id" | "dirty_at">,
  action: "upsert" | "remove"
): Promise<boolean> => {
  const cleaned = await knex.raw(
    `update newsletter_brevo_sync
        set dirty_at = null, attempts = 0, next_attempt_at = null, failure_kind = null, claimed_until = null,
            synced_at = now(), synced_action = ?, updated_at = now()
      where id = ? and dirty_at = ?::timestamptz
      returning id`,
    [action, claim.id, claim.dirty_at]
  )
  if (cleaned.rows.length > 0) return true
  await knex.raw(
    `update newsletter_brevo_sync set claimed_until = null, synced_at = now(), synced_action = ?, next_attempt_at = now(), updated_at = now()
      where id = ?`,
    [action, claim.id]
  )
  return false
}

/**
 * A SEND THAT FAILED: one more attempt counted, the next one later (`brevoSyncBackoffMinutes`), or the row dead after
 * `BREVO_SYNC_MAX_ATTEMPTS`. Only the failure's kind is kept. If the subscriber changed meanwhile (a new `dirty_at`), the count started
 * over with that change, and this attempt's failure does not count against it.
 */
export const finishSyncFailed = async (
  knex: SyncKnex,
  claim: Pick<ClaimedSync, "id" | "dirty_at" | "attempts">,
  failureKind: string
): Promise<"retry" | "dead" | "changed"> => {
  const attempts = claim.attempts + 1
  const dead = attempts >= BREVO_SYNC_MAX_ATTEMPTS
  const failed = await knex.raw(
    `update newsletter_brevo_sync
        set attempts = ?, failure_kind = ?, claimed_until = null, updated_at = now(),
            next_attempt_at = ${dead ? "null" : "now() + (? * interval '1 minute')"},
            dead_at = ${dead ? "now()" : "null"}
      where id = ? and dirty_at = ?::timestamptz
      returning id`,
    dead ? [attempts, failureKind, claim.id, claim.dirty_at] : [attempts, failureKind, brevoSyncBackoffMinutes(attempts), claim.id, claim.dirty_at]
  )
  if (failed.rows.length > 0) return dead ? "dead" : "retry"
  await knex.raw(`update newsletter_brevo_sync set claimed_until = null, updated_at = now() where id = ?`, [claim.id])
  return "changed"
}

/** What the subscriber's current state asks of Brevo. */
export type BrevoSyncAction =
  | { kind: "upsert"; unblock: boolean }
  | { kind: "remove" }

/**
 * THE STATE DECIDES, NOT THE EVENT (barracuda 73993, 1): a `confirmed` subscriber is put on the list; `pending`, `unsubscribed` or a row
 * that is gone is taken off it. A Brevo block on the address is lifted ONLY by a FRESH confirmation: one later than the last leaving
 * (barracuda 73993, 4); a name change or a re-sync of an old confirmation never lifts it.
 */
export const brevoSyncAction = (
  subscriber: { status: string; confirmed_at: Date | string | null; unsubscribed_at: Date | string | null } | null
): BrevoSyncAction => {
  if (!subscriber || subscriber.status !== "confirmed") return { kind: "remove" }
  const confirmed = subscriber.confirmed_at ? new Date(subscriber.confirmed_at).getTime() : null
  const left = subscriber.unsubscribed_at ? new Date(subscriber.unsubscribed_at).getTime() : null
  return { kind: "upsert", unblock: confirmed !== null && left !== null && confirmed > left }
}
