import { MedusaError, MedusaService } from "@medusajs/framework/utils"

import ContentPage from "./models/content-page"

export const CONTENT_PAGE_KINDS = ["ARTICLE", "PAGE"] as const
export type ContentPageKind = (typeof CONTENT_PAGE_KINDS)[number]

export type ContentPageInput = {
  kind: ContentPageKind
  handle: string
  title: string
  seo_title: string | null
  meta_description: string | null
  summary: string | null
  body_html: string
  cover_image_url: string | null
  cover_image_alt: string | null
  published_at: Date | null
  is_published: boolean
  legacy_paths: string[]
}

/** One URL segment: lower case ASCII letters and digits, single hyphens between them. */
export const HANDLE_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** A path of the old shop, as a redirect source: one leading slash, no query, no fragment, no space. */
export const LEGACY_PATH_PATTERN = /^\/[^\s?#]*$/

/**
 * What the loader may write, refused BEFORE the database: a wrong kind, a handle that is not one URL segment, an empty title or body, an
 * old path that is not a path. The store routes then never have to ask.
 */
export function assertContentPageInput(
  sourceKey: string,
  input: ContentPageInput
): void {
  const bad = (message: string) => {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, message)
  }
  if (!LEGACY_PATH_PATTERN.test(sourceKey))
    bad(`source_key is an old path, got ${JSON.stringify(sourceKey)}`)
  if (!(CONTENT_PAGE_KINDS as readonly string[]).includes(input.kind))
    bad(`kind is ARTICLE or PAGE, got ${JSON.stringify(input.kind)}`)
  if (!HANDLE_PATTERN.test(input.handle) || input.handle.length > 120)
    bad(
      `handle is one lower case URL segment, got ${JSON.stringify(input.handle)}`
    )
  if (!input.title.trim()) bad("title is empty")
  if (!input.body_html.trim()) bad("body_html is empty")
  for (const path of input.legacy_paths)
    if (!LEGACY_PATH_PATTERN.test(path))
      bad(`legacy_paths holds a path, got ${JSON.stringify(path)}`)
}

class ContentPageModuleService extends MedusaService({ ContentPage }) {
  /**
   * The whole record by the old address it came from. The unique index on `source_key` is the real guard; the lookup keeps the common
   * path off a constraint error. A second load of the same page updates the same record.
   */
  async upsertContentPageBySource(sourceKey: string, input: ContentPageInput) {
    assertContentPageInput(sourceKey, input)
    const [existing] = await this.listContentPages(
      { source_key: sourceKey },
      { take: 1 }
    )
    const data = { ...input, legacy_paths: [...input.legacy_paths] }
    if (!existing) {
      const [created] = await this.createContentPages([
        { source_key: sourceKey, ...data },
      ])
      return { page: created, created: true }
    }
    const [updated] = await this.updateContentPages([
      { id: existing.id, ...data },
    ])
    return { page: updated, created: false }
  }
}

export default ContentPageModuleService
