import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261205190000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "content_page" ("id" text not null, "kind" text not null, "source_key" text not null, "handle" text not null, "title" text not null, "seo_title" text null, "meta_description" text null, "summary" text null, "body_html" text not null, "cover_image_url" text null, "cover_image_alt" text null, "published_at" timestamptz null, "is_published" boolean not null default false, "legacy_paths" text[] not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "content_page_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_content_page_deleted_at" ON "content_page" ("deleted_at") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_content_page_source_key_unique" ON "content_page" ("source_key") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_content_page_handle_unique" ON "content_page" ("handle") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "content_page" cascade;`)
  }
}
