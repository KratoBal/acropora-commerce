import type { ContentPageInput } from "../service"

/**
 * THE PURE PART OF THE OLD-SHOP IMPORT (d99794b8, slice 2): turns one extracted row into what the content page service may write, and says what
 * it did. The script `src/scripts/import-content-pages.ts` is only the glue around it (the same split as the refund measurement).
 *
 * The rows come from the deterministic extractor (no language model): the body is already cut to an allow-list of tags. This file does NOT trust
 * that: `assertCleanBody` refuses a body that carries anything else, because the store routes hand `body_html` to the storefront and the
 * first writer must not be the first place a bad tag can get in.
 */
export type ImportImage = { index: number; legacy_src: string; alt: string }

export type ImportRow = {
  source_key: string
  kind: "ARTICLE" | "PAGE"
  handle: string
  title: string
  seo_title: string | null
  meta_description: string | null
  summary: string | null
  body_html: string
  images: ImportImage[]
  legacy_paths: string[]
  published_at: string | null
  is_published: boolean
}

/** The old shop's image address -> the address the file module serves it from (nautilus's mapping). Anything not in it is left out. */
export type ImageMap = Readonly<Record<string, string>>

export type RowPlan = {
  source_key: string
  handle: string
  input: ContentPageInput
  images_kept: number
  images_dropped: number
  cover: boolean
}

export const ALLOWED_TAGS = new Set([
  "p",
  "h2",
  "h3",
  "h4",
  "ul",
  "ol",
  "li",
  "strong",
  "em",
  "u",
  "br",
  "a",
  "img",
])

const decodeAttr = (value: string) =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
const escapeAttr = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")

const attributeOf = (tag: string, name: string): string | null => {
  const match = new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, "i").exec(tag)
  return match ? decodeAttr(match[1]) : null
}

/** Throws (naming the tag or attribute, never echoing the content) when the body holds anything outside the allow-list. */
export function assertCleanBody(html: string): void {
  for (const match of html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g)) {
    const name = match[1].toLowerCase()
    if (!ALLOWED_TAGS.has(name))
      throw new Error(`body holds a tag outside the allow-list: <${name}>`)
    for (const attribute of match[2].matchAll(/\s([a-zA-Z_:-]+)\s*=/g)) {
      const attributeName = attribute[1].toLowerCase()
      const allowed =
        (name === "a" && attributeName === "href") ||
        (name === "img" && (attributeName === "src" || attributeName === "alt"))
      if (!allowed)
        throw new Error(
          `<${name}> holds an attribute outside the allow-list: ${attributeName}`
        )
    }
    for (const attributeName of ["href", "src"]) {
      const value = attributeOf(match[0], attributeName)
      if (value !== null && !/^(https?:\/\/|\/(?!\/))/i.test(value.trim()))
        throw new Error(
          `<${name}> ${attributeName} is neither http(s) nor a path of this shop`
        )
    }
  }
}

/**
 * Every `<img>` whose source is in the map gets the mapped address; every other one is cut out (barracuda, #941: an image still pointing at the
 * old shop would 400 in the storefront's optimiser). A paragraph left empty by the cut goes with it.
 */
export function rewriteImages(
  html: string,
  map: ImageMap
): { html: string; kept: number; dropped: number } {
  let kept = 0
  let dropped = 0
  const rewritten = html.replace(/<img\b[^>]*>/gi, (tag) => {
    const source = attributeOf(tag, "src")
    const target = source !== null ? map[source] : undefined
    if (!target) {
      dropped++
      return ""
    }
    kept++
    const alt = attributeOf(tag, "alt") ?? ""
    return `<img src="${escapeAttr(target)}" alt="${escapeAttr(alt)}">`
  })
  return {
    html: rewritten.replace(/<p>(\s|<br\s*\/?>)*<\/p>\s*/gi, "").trim(),
    kept,
    dropped,
  }
}

/**
 * A body that OPENS with a paragraph holding only an image: that image is the cover (shown above the title block), and leaves the body so it is
 * not shown twice. Any other body has no cover: an image deeper in the text stays where the author put it.
 */
export function splitCover(html: string): {
  body: string
  cover: { src: string; alt: string } | null
} {
  const match = /^\s*<p>\s*(<img\b[^>]*>)\s*<\/p>\s*/i.exec(html)
  if (!match) return { body: html, cover: null }
  const src = attributeOf(match[1], "src")
  if (!src) return { body: html, cover: null }
  return {
    body: html.slice(match[0].length).trim(),
    cover: { src, alt: attributeOf(match[1], "alt") ?? "" },
  }
}

export function planRow(row: ImportRow, map: ImageMap): RowPlan {
  assertCleanBody(row.body_html)
  const images = rewriteImages(row.body_html, map)
  const { body, cover } = splitCover(images.html)
  const input: ContentPageInput = {
    kind: row.kind,
    handle: row.handle,
    title: row.title,
    seo_title: row.seo_title,
    meta_description: row.meta_description,
    summary: row.summary,
    body_html: body,
    cover_image_url: cover?.src ?? null,
    // an empty alt would be a decorative image, but the cover is the article's picture: the title names it
    cover_image_alt: cover ? cover.alt.trim() || row.title : null,
    published_at: row.published_at ? new Date(row.published_at) : null,
    is_published: row.is_published,
    legacy_paths: [...row.legacy_paths],
  }
  return {
    source_key: row.source_key,
    handle: row.handle,
    input,
    images_kept: images.kept,
    images_dropped: images.dropped,
    cover: cover !== null,
  }
}

/** Plans every row; a duplicate handle or source key inside the data is refused before anything is written. */
export function planImport(
  rows: readonly ImportRow[],
  map: ImageMap
): RowPlan[] {
  const handles = new Set<string>()
  const sources = new Set<string>()
  return rows.map((row) => {
    if (handles.has(row.handle))
      throw new Error(`duplicate handle in the data: ${row.handle}`)
    if (sources.has(row.source_key))
      throw new Error(`duplicate source_key in the data: ${row.source_key}`)
    handles.add(row.handle)
    sources.add(row.source_key)
    return planRow(row, map)
  })
}
