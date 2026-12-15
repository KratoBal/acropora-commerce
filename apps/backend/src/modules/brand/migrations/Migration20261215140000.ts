import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/** The brand page's template fields (card 15b5ad54): all nullable, the tile switch on by default, so the existing rows stay valid and keep their page as it is. */
export class Migration20261215140000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "brand" add column if not exists "accent_color" text null, add column if not exists "hero_image_url" text null, add column if not exists "hero_image_mobile_url" text null, add column if not exists "tagline" text null, add column if not exists "facts" jsonb null, add column if not exists "gallery" jsonb null, add column if not exists "category_images" jsonb null, add column if not exists "show_tile_section" boolean not null default true;`,
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "brand" drop column if exists "accent_color", drop column if exists "hero_image_url", drop column if exists "hero_image_mobile_url", drop column if exists "tagline", drop column if exists "facts", drop column if exists "gallery", drop column if exists "category_images", drop column if exists "show_tile_section";`,
    )
  }
}
