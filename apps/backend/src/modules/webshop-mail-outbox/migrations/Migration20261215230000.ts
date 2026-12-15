import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * THE OLD SHOP'S CLOSING MAIL'S RESERVATIONS (V1 K6; barracuda 74868): one row per UNAS customer, written before the send, unique by key.
 * A new table; nothing else is read or written.
 * ROLLBACK: drop the table. The previous code does not know it; a rollback forgets who got the closing mail, so it waits until the
 * mail's run is over.
 */
export class Migration20261215230000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "unas_closing_send" ("id" text not null, "key" text not null, "state" text check ("state" in ('sending', 'sent', 'uncertain')) not null, "sent_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "unas_closing_send_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_unas_closing_send_deleted_at" ON "unas_closing_send" ("deleted_at") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_unas_closing_send_key_unique" ON "unas_closing_send" ("key") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "unas_closing_send" cascade;`)
  }
}
