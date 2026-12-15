import { model } from "@medusajs/framework/utils"

/**
 * THE BREVO SYNC OF ONE SUBSCRIBER (card 33d257e5, S1; plan agents/nautilus/tervek/brevo-hirlevel-terv-2026-12-15.md): the shop's table
 * stays the truth, Brevo gets a copy to send from. One row per subscriber, never per change: a change marks the row dirty, and the job
 * sends the row's CURRENT state (a `confirmed` subscriber is upserted to the list, anything else is taken off it), so an old action can
 * never overtake a newer one (barracuda 73993, 1). The row holds no address: the job reads it from the subscriber when it sends
 * (barracuda 73993, 5).
 *
 *   dirty_at         when the subscriber last changed and has not been sent since; null when Brevo has the current state. The job
 *                    clears it only if it is still the value it read, so a change during a send keeps the row dirty.
 *   claimed_until    an attempt holds the row while this is in the future (`brevo-sync.ts`): a second job instance skips it
 *                    (barracuda 73993, 2); a crashed attempt leaves it to run out.
 *   attempts, next_attempt_at, failure_kind
 *                    the retry: the failure's kind only (a code, never the provider's text, which can quote the address).
 *   dead_at          too many failures (`BREVO_SYNC_MAX_ATTEMPTS`): no more tries until the subscriber changes again; the
 *                    diagnostics count these (barracuda 73993, 3).
 *   synced_at, synced_action
 *                    the last successful send and what it was (`upsert` or `remove`).
 */
export const NewsletterBrevoSync = model
  .define("newsletter_brevo_sync", {
    id: model.id({ prefix: "nlbrevo" }).primaryKey(),
    subscriber_id: model.text(),
    dirty_at: model.dateTime().nullable(),
    attempts: model.number().default(0),
    next_attempt_at: model.dateTime().nullable(),
    claimed_until: model.dateTime().nullable(),
    failure_kind: model.text().nullable(),
    dead_at: model.dateTime().nullable(),
    synced_at: model.dateTime().nullable(),
    synced_action: model.text().nullable(),
  })
  .indexes([
    {
      name: "IDX_newsletter_brevo_sync_subscriber_unique",
      on: ["subscriber_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    { name: "IDX_newsletter_brevo_sync_due", on: ["dirty_at", "next_attempt_at"], where: "deleted_at IS NULL" },
  ])

export default NewsletterBrevoSync
