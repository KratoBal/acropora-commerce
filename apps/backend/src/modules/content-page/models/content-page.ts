import { model } from "@medusajs/framework/utils"

/**
 * A CONTENT PAGE of the shop: an article of the knowledge base (Tudástár) or a plain page (Rólunk, cégtörténet, Szolgáltatások), served at
 * `/hu/tudastar/{handle}` and `/hu/{handle}` (card d99794b8, task t-20261205-blog-atkoltozes; Balázs, 2026-12-05 17:30 UTC).
 *
 * The first writer is the one-off loader that moves the old shop's blog (`src/scripts/blog-import`); a later owner (the Acropora OS, like the
 * landing page) can write the same record. `source_key` is what makes the load repeatable: the OLD address a page came from (`/icp`,
 * `/spg/821031,2564399/...`), unique, so a second run updates the same record instead of adding another. `legacy_paths` are the old
 * addresses that redirect to the page (the redirect rules are written from them, not by this module).
 *
 * `body_html` is HTML that was cleaned before it was stored AND is cleaned again when the storefront renders it: it is never inserted raw.
 */
export const ContentPage = model
  .define("content_page", {
    id: model.id({ prefix: "cpage" }).primaryKey(),
    /** ARTICLE (in the Tudástár list) or PAGE (a page of its own). */
    kind: model.text(),
    /** The old address this page came from: the load's idempotency key. */
    source_key: model.text(),
    /** One URL segment, lower case ASCII and hyphens. */
    handle: model.text(),
    title: model.text(),
    seo_title: model.text().nullable(),
    meta_description: model.text().nullable(),
    /** The short text of the list card. */
    summary: model.text().nullable(),
    body_html: model.text(),
    cover_image_url: model.text().nullable(),
    cover_image_alt: model.text().nullable(),
    /** The article's date in the old shop; the list is newest first. */
    published_at: model.dateTime().nullable(),
    is_published: model.boolean().default(false),
    /** The old addresses that redirect here (array of paths). */
    legacy_paths: model.array(),
  })
  .indexes([
    {
      name: "IDX_content_page_source_key_unique",
      on: ["source_key"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_content_page_handle_unique",
      on: ["handle"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ])

export default ContentPage
