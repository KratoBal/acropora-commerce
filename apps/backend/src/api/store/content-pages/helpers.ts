import { MedusaContainer } from "@medusajs/framework"

import { CONTENT_PAGE_MODULE } from "../../../modules/content-page"
import ContentPageModuleService from "../../../modules/content-page/service"

export const resolveContentPageService = (
  scope: MedusaContainer
): ContentPageModuleService => scope.resolve(CONTENT_PAGE_MODULE)

type Row = {
  kind: string
  handle: string
  title: string
  seo_title: string | null
  meta_description: string | null
  summary: string | null
  body_html: string
  cover_image_url: string | null
  cover_image_alt: string | null
  published_at: Date | string | null
  updated_at?: Date | string | null
}

/**
 * What a visitor may see: no `source_key` (the old address the load keyed on), no `legacy_paths`, no publish flag. The LIST goes out
 * without the body: a Tudástár list of 22 articles must not carry 22 articles.
 */
export const forStoreList = (page: Row) => ({
  kind: page.kind,
  handle: page.handle,
  title: page.title,
  summary: page.summary,
  cover_image_url: page.cover_image_url,
  cover_image_alt: page.cover_image_alt,
  published_at: page.published_at ?? null,
  updated_at: page.updated_at ?? null,
})

export const forStore = (page: Row) => ({
  ...forStoreList(page),
  seo_title: page.seo_title,
  meta_description: page.meta_description,
  body_html: page.body_html,
})
