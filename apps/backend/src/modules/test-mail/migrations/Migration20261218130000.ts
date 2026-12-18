import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * THE TEST SHOP'S MAIL COLLECTOR (task teszt-levelgyujto-commerce): a new table, nothing else is read or written. The module is loaded
 * on a shop that is not production only, so the production shop never runs this migration.
 * ROLLBACK: drop the table; the previous code does not know it, and the collected test mails go with it.
 */
export class Migration20261218130000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "test_mail" ("id" text not null, "template" text not null, "trigger_type" text null, "resource_type" text null, "resource_id" text null, "idempotency_key" text null, "to" text not null, "subject" text not null, "text" text not null, "html" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "test_mail_pkey" primary key ("id"));`
    )
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_test_mail_deleted_at" ON "test_mail" ("deleted_at") WHERE deleted_at IS NULL;`)
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_test_mail_idempotency_key_unique" ON "test_mail" ("idempotency_key") WHERE deleted_at IS NULL AND idempotency_key IS NOT NULL;`
    )
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_test_mail_created_at" ON "test_mail" ("created_at") WHERE deleted_at IS NULL;`)
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "test_mail" cascade;`)
  }
}
