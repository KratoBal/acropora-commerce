import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * A DISCARDED MAIL (card ab9a3cff): who threw a stuck mail away, and when. Additive; the existing rows stay as they are (not discarded).
 * ROLLBACK: drop the two columns.
 */
export class Migration20261203120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table if exists "webshop_mail_outbox" add column if not exists "discarded_at" timestamptz null;`)
    this.addSql(`alter table if exists "webshop_mail_outbox" add column if not exists "discarded_by" text null;`)
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "webshop_mail_outbox" drop column if exists "discarded_by";`)
    this.addSql(`alter table if exists "webshop_mail_outbox" drop column if exists "discarded_at";`)
  }
}
