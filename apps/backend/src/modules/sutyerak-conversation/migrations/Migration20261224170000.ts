import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/** The shop chat's stored conversations of signed-in customers (card 99a83bee). A new table; nothing existing changes. */
export class Migration20261224170000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "sutyerak_conversation" ("id" text not null, "customer_id" text not null, "title" text not null, "turns" jsonb not null, "questions" integer not null, "last_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "sutyerak_conversation_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_sutyerak_conversation_deleted_at" ON "sutyerak_conversation" ("deleted_at") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_sutyerak_conversation_customer" ON "sutyerak_conversation" ("customer_id", "last_at") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "sutyerak_conversation" cascade;`)
  }
}
