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

/** The width and height (pixels) of a stored image, by the address it is served from. */
export type ImageDimensions = Readonly<
  Record<string, { width: number; height: number }>
>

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

/**
 * A tag the gate can READ: lower case name, attributes only as ` name="value"` with a DOUBLE-quoted value that holds no raw `<` or `>`. Anything
 * else (single-quoted or unquoted values, a `>` inside a value, an upper case tag) does not match, stays in the remainder, and the remainder
 * must hold no `<` and no `>` at all (barracuda, #942): the first version looked for `>` with a regex and an attribute value could hide one.
 */
const TAG_TOKEN =
  /<(\/?)([a-z][a-z0-9]*)((?:\s+[a-z][a-z-]*="[^"<>]*")*)\s*(\/?)>/g
const ATTRIBUTE = /\s+([a-z][a-z-]*)="([^"]*)"/g
/** An address a visitor may follow: http(s) in full, or a path of this shop (one slash, never `//` or `/\`, which a browser reads as another host). */
const SAFE_ADDRESS = /^(https?:\/\/[^\s\\]+|\/(?![/\\])[^\s\\]*)$/i

/** Throws (naming the tag or attribute, never echoing the content) when the body holds anything outside the allow-list. */
export function assertCleanBody(html: string): void {
  let remainder = ""
  let last = 0
  for (const match of html.matchAll(TAG_TOKEN)) {
    remainder += html.slice(last, match.index)
    last = match.index + match[0].length
    const [, closing, name, attributes] = match
    if (!ALLOWED_TAGS.has(name))
      throw new Error(`body holds a tag outside the allow-list: <${name}>`)
    if (closing && attributes.trim())
      throw new Error(`a closing tag </${name}> carries attributes`)
    for (const attribute of attributes.matchAll(ATTRIBUTE)) {
      const attributeName = attribute[1]
      const allowed =
        (name === "a" && attributeName === "href") ||
        (name === "img" &&
          (attributeName === "src" ||
            attributeName === "alt" ||
            attributeName === "width" ||
            attributeName === "height"))
      if (!allowed)
        throw new Error(
          `<${name}> holds an attribute outside the allow-list: ${attributeName}`
        )
      if (
        (attributeName === "width" || attributeName === "height") &&
        !/^[1-9]\d{0,4}$/.test(attribute[2])
      )
        throw new Error(
          `<${name}> ${attributeName} is not a whole number of pixels`
        )
      if (
        (attributeName === "href" || attributeName === "src") &&
        !SAFE_ADDRESS.test(decodeAttr(attribute[2]))
      )
        throw new Error(
          `<${name}> ${attributeName} is neither http(s) nor a path of this shop`
        )
    }
  }
  remainder += html.slice(last)
  if (/[<>]/.test(remainder))
    throw new Error(
      "body holds markup the gate cannot read: a raw < or > outside a plain, double-quoted tag"
    )
}

/**
 * Every `<img>` whose source is in the map gets the mapped address; every other one is cut out (barracuda, #941: an image still pointing at the
 * old shop would 400 in the storefront's optimiser). A paragraph left empty by the cut goes with it.
 */
export function rewriteImages(
  html: string,
  map: ImageMap,
  dimensions: ImageDimensions = {}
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
    // the size of the stored file, when known: the page keeps the image's room while it loads (no jump), and the renderer can ask for a variant
    const size = dimensions[target]
    const sizeAttributes = size
      ? ` width="${size.width}" height="${size.height}"`
      : ""
    return `<img src="${escapeAttr(target)}" alt="${escapeAttr(alt)}"${sizeAttributes}>`
  })
  return {
    html: rewritten.replace(/<p>(\s|<br\s*\/?>)*<\/p>\s*/gi, "").trim(),
    kept,
    dropped,
  }
}

/** How many of a body's opening blocks may hold the cover: the title, the byline and the intro lines come first (measured 2026-12-05: the image sits in the 3rd to 5th block). */
export const COVER_WINDOW = 5

/**
 * The cover is the first paragraph holding ONLY an image among the first COVER_WINDOW blocks of the body, and it leaves the body, so it is not
 * shown twice. An image deeper in the text, or one that shares its paragraph with text, stays where the author put it and gives no cover.
 * (The first version took only a body that OPENED with the image: measured on the 24 old pages, none does, so no page ever had a cover.)
 */
export function splitCover(html: string): {
  body: string
  cover: { src: string; alt: string } | null
} {
  const blocks = [
    ...html.matchAll(/<(p|h2|h3|h4|ul|ol)\b[^>]*>[\s\S]*?<\/\1>/gi),
  ].slice(0, COVER_WINDOW)
  for (const block of blocks) {
    const only = /^<p>\s*(<img\b[^>]*>)\s*<\/p>$/i.exec(block[0])
    if (!only) continue
    const src = attributeOf(only[1], "src")
    if (!src) continue
    const start = block.index
    return {
      body: `${html.slice(0, start)}${html.slice(start + block[0].length)}`
        .replace(/\n{2,}/g, "\n")
        .trim(),
      cover: { src, alt: attributeOf(only[1], "alt") ?? "" },
    }
  }
  return { body: html, cover: null }
}

export function planRow(
  row: ImportRow,
  map: ImageMap,
  dimensions: ImageDimensions = {}
): RowPlan {
  assertCleanBody(row.body_html)
  const images = rewriteImages(row.body_html, map, dimensions)
  // only an ARTICLE has a cover: a PAGE (Rolunk, Cegtortenet) keeps its picture where the author put it (the history page opens with a header banner,
  // which is no article photo), and it is no Article for the search engines either
  const { body, cover } =
    row.kind === "ARTICLE"
      ? splitCover(images.html)
      : { body: images.html, cover: null }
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
  map: ImageMap,
  dimensions: ImageDimensions = {}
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
    return planRow(row, map, dimensions)
  })
}

/** The fields of a stored page that the import writes (Date or ISO string for the date, null for no array). */
export type StoredPage = Omit<
  ContentPageInput,
  "kind" | "published_at" | "legacy_paths"
> & {
  /** the model stores it as text; a value outside ARTICLE and PAGE then simply differs from the input */
  kind: string
  published_at: Date | string | null
  legacy_paths: string[] | null
}

/**
 * ONE canonical text of EVERY field the import writes, in a fixed key order: the date as an instant, the array element by element. Two pages are
 * the same only when these texts are equal, so a later data fix that touches ANY field (the SEO fields, the summary, the kind, the date, the
 * cover alt, the legacy paths that become redirects) is an update and is written (barracuda, #942: the first version compared five fields).
 */
export function canonicalInput(page: StoredPage | ContentPageInput): string {
  return JSON.stringify([
    page.kind,
    page.handle,
    page.title,
    page.seo_title ?? null,
    page.meta_description ?? null,
    page.summary ?? null,
    page.body_html,
    page.cover_image_url ?? null,
    page.cover_image_alt ?? null,
    page.published_at ? new Date(page.published_at).toISOString() : null,
    page.is_published,
    [...(page.legacy_paths ?? [])],
  ])
}

/**
 * THE WAY BACK (acrobot 66883): which stored pages the `unpublish` mode would hide: those of THIS import (by the old address they came from) that are
 * published now. A page of another source, and a page already hidden, are not touched. The ids go to the service; the data stays, so the `apply` that
 * follows (the data says `is_published: true`) publishes the same records again.
 */
export function unpublishTargets(
  stored: readonly { id: string; source_key: string; is_published: boolean }[],
  sourceKeys: readonly string[]
): string[] {
  const mine = new Set(sourceKeys)
  return stored
    .filter((page) => mine.has(page.source_key) && page.is_published)
    .map((page) => page.id)
}

export type ImportAction = "create" | "update" | "unchanged"

export function importAction(
  stored: StoredPage | undefined,
  input: ContentPageInput
): ImportAction {
  if (!stored) return "create"
  return canonicalInput(stored) === canonicalInput(input)
    ? "unchanged"
    : "update"
}
