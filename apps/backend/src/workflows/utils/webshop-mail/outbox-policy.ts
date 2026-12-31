import type { OsRenderFailure } from "./os-mail-render"

/**
 * THE MAIL OUTBOX'S RULES (Balázs, 2026-10-05 20:11 UTC: no built-in fallback
 * mail; when the OS cannot render, the mail waits and is tried again every
 * few minutes, and one not sent within an hour is reported, in the OS and to
 * acrobot).
 *
 *   transient failure   retried: 2, 4, 8, 15, 15 ... minutes
 *   permanent / config  not retried on a timer: reported at once (a bad
 *                       template or a wrong token does not mend itself)
 *   an hour unsent      reported, once
 */
export const OUTBOX_RETRY_MAX_MINUTES = 15
export const OUTBOX_STUCK_AFTER_MS = 60 * 60 * 1000

const MINUTE_MS = 60 * 1000

/** Minutes to the next try after the `attempts`-th failed one (1 = the first). */
export const retryDelayMinutes = (attempts: number): number =>
  Math.min(2 ** Math.max(1, attempts), OUTBOX_RETRY_MAX_MINUTES)

export type OutboxRowState = {
  created_at: Date | string
  sent_at: Date | string | null
  attempts: number
  /** Set by a failure (`transient`, `permanent`, `config`); as stored, a string. */
  failure_kind: OsRenderFailure["kind"] | string | null
  alerted_at: Date | string | null
}

/** What happens after a failed try: the next time, or none (report instead). */
export const afterFailure = (
  failure: OsRenderFailure,
  attempts: number,
  now: Date
): { next_attempt_at: Date | null; failure_kind: OsRenderFailure["kind"] } => ({
  next_attempt_at:
    failure.kind === "transient" ? new Date(now.getTime() + retryDelayMinutes(attempts) * MINUTE_MS) : null,
  failure_kind: failure.kind,
})

/** Stuck: not sent, and either cannot be sent by retrying, or an hour has passed. */
export const isStuck = (row: OutboxRowState, now: Date): boolean =>
  !row.sent_at &&
  (row.failure_kind === "permanent" ||
    row.failure_kind === "config" ||
    now.getTime() - new Date(row.created_at).getTime() >= OUTBOX_STUCK_AFTER_MS)

/** Report a stuck mail once. */
export const needsAlert = (row: OutboxRowState, now: Date): boolean => isStuck(row, now) && !row.alerted_at

/** Medusa 2.23's reset token lifetime (a constant inside core-flows, not configurable); the mail names it. */
export const PASSWORD_RESET_VALID_MINUTES = 15

/** A link with less than this left is held back: the mail has to arrive and be opened too. */
export const PASSWORD_RESET_MIN_LEFT_MINUTES = 3

/**
 * A RESET MAIL THAT WAITED TOO LONG (the OS or the mailbox did not take it, and the retry comes at 2, 6, 14, 29 minutes): its link is dead, or
 * as good as dead, when the mail arrives. The outbox closes such a row instead of sending it (`runWebshopMailOutbox`). `created_at` is the
 * token's own moment: the row is written when the request comes in.
 */
export const passwordResetLinkSpent = (row: { template: string; created_at: Date | string }, now: Date): boolean =>
  row.template === "password-reset" &&
  now.getTime() - new Date(row.created_at).getTime() > (PASSWORD_RESET_VALID_MINUTES - PASSWORD_RESET_MIN_LEFT_MINUTES) * 60_000
