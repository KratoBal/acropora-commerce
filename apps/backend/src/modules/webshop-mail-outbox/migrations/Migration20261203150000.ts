import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * A CLAIM ON A MAIL ABOUT TO GO OUT (card 25590f0f): until when the outbox job holds the row. Additive and nullable; the existing rows
 * stay as they are (not claimed), nothing is read from or written to another column.
 * ROLLBACK: drop the column. Before the rollback the job and the discard of the previous code simply do not look at it.
 */
export class Migration20261203150000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table if exists "webshop_mail_outbox" add column if not exists "claimed_until" timestamptz null;`)
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "webshop_mail_outbox" drop column if exists "claimed_until";`)
  }
}
