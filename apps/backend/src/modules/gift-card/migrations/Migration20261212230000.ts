import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/** The gift card designs (card fc2b3d19, slice S3), written by the OS. Only the class is exported. */
export class Migration20261212230000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "gift_card_design" ("id" text not null, "slug" text not null, "name_hu" text not null, "name_en" text not null, "image_url" text null, "sort" integer not null default 0, "active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "gift_card_design_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_gift_card_design_deleted_at" ON "gift_card_design" ("deleted_at") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_gift_card_design_slug_unique" ON "gift_card_design" ("slug") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "gift_card_design" cascade;`)
  }
}
