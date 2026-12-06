import type { DiscardKnex } from "./discard"

/** How long an attempt holds a row: the render's own timeout (10 s) and the send fit in it many times over; a crash frees the row after this. */
export const CLAIM_SECONDS = 300

/**
 * THE JOB'S CLAIM ON ONE MAIL, IN ONE CONDITIONAL STATEMENT (card 25590f0f, the window #932 left open). The row is taken only if it is
 * still unsent, not discarded and not held by another attempt whose claim has not run out; the check and the write are ONE
 * `update ... where`, and the time is the DATABASE's (`now()`), so two instances of the job and a colleague's discard all measure
 * against one clock. Returns whether THIS call took the row: `false` means it has gone out, was discarded, was not there, or another
 * attempt holds it (the caller reads the row again to say which).
 *
 * The discard (`discard.ts`) refuses a row while this claim runs, so once a call has returned `true` nobody can discard the mail
 * before the attempt has written its result, FOR THE LENGTH OF THE CLAIM (`CLAIM_SECONDS`): an attempt that outlives it, or one that
 * crashed, no longer holds the row, and a second attempt that then sends the same mail is stopped only by the notification module's own
 * idempotency key.
 */
export const claimUnsentMail = async (knex: DiscardKnex, id: string, seconds: number = CLAIM_SECONDS): Promise<boolean> => {
  const claimed = await knex.raw(
    `update webshop_mail_outbox
       set claimed_until = now() + (? * interval '1 second'), updated_at = now()
     where id = ? and sent_at is null and discarded_at is null and deleted_at is null
       and (claimed_until is null or claimed_until <= now())
     returning id`,
    [seconds, id]
  )
  return claimed.rows.length > 0
}
