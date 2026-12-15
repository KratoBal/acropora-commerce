import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * WHERE A LEAVING CAME FROM (card 33d257e5, S2): `link` (the shop's own leaving link) or `brevo` (a Brevo campaign's leaving, confirmed
 * against Brevo before it is recorded). Nullable and additive: the rows before this left by the link, or never left.
 */
export class Migration20261215180000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table if exists "newsletter_subscriber" add column if not exists "unsubscribed_via" text null;`)
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "newsletter_subscriber" drop column if exists "unsubscribed_via";`)
  }
}
