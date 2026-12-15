import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * THE BREVO SYNC (card 33d257e5, S1): one row per subscriber, marking whether Brevo has its current state. Additive: a new table, no
 * change to `newsletter_subscriber`; nothing writes to it while `ACROPORA_BREVO_SYNC` is not `on` except the marking itself.
 */
export class Migration20261215170000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "newsletter_brevo_sync" ("id" text not null, "subscriber_id" text not null, "dirty_at" timestamptz null, "attempts" integer not null default 0, "next_attempt_at" timestamptz null, "claimed_until" timestamptz null, "failure_kind" text null, "dead_at" timestamptz null, "synced_at" timestamptz null, "synced_action" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "newsletter_brevo_sync_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_newsletter_brevo_sync_deleted_at" ON "newsletter_brevo_sync" ("deleted_at") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_newsletter_brevo_sync_subscriber_unique" ON "newsletter_brevo_sync" ("subscriber_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_newsletter_brevo_sync_due" ON "newsletter_brevo_sync" ("dirty_at", "next_attempt_at") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "newsletter_brevo_sync" cascade;`)
  }
}
