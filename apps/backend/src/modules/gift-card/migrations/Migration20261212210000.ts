import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/** A gift card bought in the shop (card fc2b3d19, slice S2): its purchase row, and the card's source and order. Only the class is exported. */
export class Migration20261212210000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table if exists "gift_card" add column if not exists "source" text null, add column if not exists "order_id" text null;`)
    this.addSql(
      `create table if not exists "gift_card_purchase" ("id" text not null, "order_id" text not null, "display_id" integer null, "state" text not null default 'placed', "design_id" text not null, "amount" integer not null, "currency_code" text not null default 'huf', "message" text not null, "from_name" text not null, "buyer_email" text not null, "recipient_email" text null, "to_self" boolean not null default false, "send_at" timestamptz null, "expires_at" timestamptz not null, "gift_card_id" text null, "captured_at" timestamptz null, "issued_at" timestamptz null, "sent_at" timestamptz null, "confirmed_at" timestamptz null, "notified_at" timestamptz null, "attempts" integer not null default 0, "next_attempt_at" timestamptz null, "last_error" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "gift_card_purchase_pkey" primary key ("id"), constraint "gift_card_purchase_amount_check" check ("amount" >= 1));`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_gift_card_purchase_deleted_at" ON "gift_card_purchase" ("deleted_at") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_gift_card_purchase_order_unique" ON "gift_card_purchase" ("order_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_gift_card_purchase_state" ON "gift_card_purchase" ("state") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "gift_card_purchase" cascade;`)
    this.addSql(`alter table if exists "gift_card" drop column if exists "source", drop column if exists "order_id";`)
  }
}
