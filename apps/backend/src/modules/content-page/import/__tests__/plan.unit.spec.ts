import { assertContentPageInput } from "../../service"
import { IMPORT_ROWS } from "../data"
import { IMAGE_DIMENSIONS } from "../image-dimensions"
import { IMAGE_MAP } from "../image-map"
import {
  assertCleanBody,
  canonicalInput,
  importAction,
  planImport,
  planRow,
  unpublishTargets,
  rewriteImages,
  splitCover,
  type ImportRow,
  type StoredPage,
} from "../plan"

const row = (override: Partial<ImportRow> = {}): ImportRow => ({
  source_key: "/icp",
  kind: "ARTICLE",
  handle: "mi-is-az-az-icp-teszt",
  title: "Mi is az az ICP teszt?",
  seo_title: null,
  meta_description: null,
  summary: null,
  body_html: "<p>Szoveg</p>",
  images: [],
  legacy_paths: ["/icp"],
  published_at: null,
  is_published: true,
  ...override,
})

const OLD = "https://shop.acropora.hu/shop_ordered/47679/pic/a.jpg"
const NEW = "https://commerce-stage.acropora.hu/static/a.jpg"

/**
 * THE OLD-SHOP IMPORT PLAN (d99794b8, slice 2). WHAT TURNS IT RED: a body with a tag, an attribute or an address scheme outside the allow-list
 * gets through; an image the map does not know stays in the body (it would 400 in the storefront's optimiser); a mapped image is not rewritten;
 * the cover image is shown twice (cover and body) or an image deeper in the text becomes the cover; a duplicate handle or source key in the data
 * is not refused; and the committed data itself is not a valid, clean set of 24 rows.
 */
describe("assertCleanBody", () => {
  it("accepts the allow-listed tags, href and src/alt", () => {
    expect(() =>
      assertCleanBody(
        `<h2>Cim</h2><p>Egy <strong>fontos</strong> <a href="https://x.hu/a?b=1&amp;c=2">link</a> es <a href="/hu/tudastar/x">belso</a><br /></p><ul><li>a</li></ul><img src="${NEW}" alt="">`
      )
    ).not.toThrow()
  })

  it.each([
    ["a script", "<p>x</p><script>alert(1)</script>", "script"],
    ["an iframe", '<iframe src="https://x.hu"></iframe>', "iframe"],
    ["an event handler", '<p onclick="x()">a</p>', "onclick"],
    ["a style attribute", '<p style="color:red">a</p>', "style"],
    ["a table", "<table><tr><td>a</td></tr></table>", "table"],
  ])("refuses %s", (_name, html, needle) => {
    expect(() => assertCleanBody(html)).toThrow(needle)
  })

  it("refuses a javascript: address and a protocol-relative one", () => {
    expect(() =>
      assertCleanBody('<a href="javascript:alert(1)">x</a>')
    ).toThrow("neither http(s)")
    expect(() => assertCleanBody('<a href="//evil.example/x">x</a>')).toThrow(
      "neither http(s)"
    )
  })
})

/*
  THE GATE READS ONLY WHAT IT CAN PARSE (barracuda, #942). WHAT TURNS IT RED: a single-quoted or unquoted href holding javascript: passes because the
  attribute reader only knew the double-quoted form; a `>` inside a quoted value ends the tag early so the attribute behind it (an event handler)
  is never looked at; a backslash address is read by a browser as another host.
*/
describe("assertCleanBody: the shapes a regex gate used to miss", () => {
  it.each([
    ["a single-quoted javascript: href", "<a href='javascript:alert(1)'>x</a>"],
    ["an unquoted javascript: href", "<a href=javascript:alert(1)>x</a>"],
    [
      "a > inside a quoted value hiding an event handler",
      '<a href="/x>" onmouseover="alert(1)">x</a>',
    ],
    ["a < inside a quoted value", '<img src="/x<y" alt="">'],
    ["an upper case tag", "<P>x</P>"],
    ["a closing tag with attributes", '<p>x</p onclick="a()">'],
    ["a raw > in the text", "<p>a > b</p>"],
    ["a stray <", "<p>a < b</p>"],
  ])("refuses %s", (_name, html) => {
    expect(() => assertCleanBody(html)).toThrow()
  })

  it("refuses a backslash address and a space in an address", () => {
    expect(() => assertCleanBody('<a href="/\\evil.example">x</a>')).toThrow(
      "neither http(s)"
    )
    expect(() => assertCleanBody('<a href="https://x.hu/a b">x</a>')).toThrow(
      "neither http(s)"
    )
  })

  it("still accepts escaped text and an escaped ampersand in an address", () => {
    expect(() =>
      assertCleanBody(
        '<p>a &gt; b &amp; c &lt; d</p><a href="https://x.hu/?a=1&amp;b=2">l</a>'
      )
    ).not.toThrow()
  })
})

/*
  THE IMAGE SIZE (acrobot 66844, nautilus 66839): a body image without width and height makes the page jump while it loads. WHAT TURNS IT RED: a mapped image
  written without its size; a size the gate would not accept (a unit, a zero, a letter) getting into the body; a stored image that has no size in the
  generated table, or one the file module does not serve; a body image on the real data without width and height.
*/
describe("image sizes", () => {
  it("rewriteImages writes the width and height of a stored image, and none for an image without a known size", () => {
    const withSize = rewriteImages(
      `<p><img src="${OLD}" alt="Kep"></p>`,
      { [OLD]: NEW },
      { [NEW]: { width: 1200, height: 628 } }
    )
    expect(withSize.html).toBe(
      `<p><img src="${NEW}" alt="Kep" width="1200" height="628"></p>`
    )
    const without = rewriteImages(`<p><img src="${OLD}" alt="Kep"></p>`, {
      [OLD]: NEW,
    })
    expect(without.html).toBe(`<p><img src="${NEW}" alt="Kep"></p>`)
  })

  it("the gate accepts whole-pixel width and height on an image and nothing else", () => {
    expect(() =>
      assertCleanBody(
        `<p><img src="${NEW}" alt="" width="1200" height="628"></p>`
      )
    ).not.toThrow()
    for (const bad of [
      'width="12px"',
      'width="0"',
      'height="auto"',
      'width="01"',
      'height="123456"',
    ])
      expect(() =>
        assertCleanBody(`<p><img src="${NEW}" alt="" ${bad}></p>`)
      ).toThrow("whole number of pixels")
    expect(() => assertCleanBody('<a href="/x" width="10">x</a>')).toThrow(
      "outside the allow-list"
    )
  })

  it("every stored image of the map has a size, at most 1600 pixels on the long edge, and no size belongs to an unknown address", () => {
    const stored = new Set(Object.values(IMAGE_MAP))
    expect(new Set(Object.keys(IMAGE_DIMENSIONS))).toEqual(stored)
    for (const { width, height } of Object.values(IMAGE_DIMENSIONS)) {
      expect(Number.isInteger(width) && Number.isInteger(height)).toBe(true)
      expect(Math.min(width, height)).toBeGreaterThan(0)
      expect(Math.max(width, height)).toBeLessThanOrEqual(1600)
    }
  })

  it("on the real data every body image carries its width and height", () => {
    for (const plan of planImport(IMPORT_ROWS, IMAGE_MAP, IMAGE_DIMENSIONS))
      for (const tag of plan.input.body_html.match(/<img\b[^>]*>/g) ?? [])
        expect(tag).toMatch(/\swidth="\d+"\sheight="\d+"/)
  })
})

describe("rewriteImages", () => {
  it("rewrites a mapped image and cuts an unmapped one with its empty paragraph", () => {
    const result = rewriteImages(
      `<p><img src="${OLD}" alt="Egy akvarium"></p><p><img src="https://shop.acropora.hu/other.png" alt="x" /></p><p>Szoveg</p>`,
      { [OLD]: NEW }
    )
    expect(result.kept).toBe(1)
    expect(result.dropped).toBe(1)
    expect(result.html).toBe(
      `<p><img src="${NEW}" alt="Egy akvarium"></p><p>Szoveg</p>`
    )
  })

  it("an empty map leaves no image at all", () => {
    const result = rewriteImages(`<p>a</p><p><img src="${OLD}" alt=""></p>`, {})
    expect(result).toEqual({ html: "<p>a</p>", kept: 0, dropped: 1 })
  })

  it("matches a source whose ampersand is escaped in the body", () => {
    const old = "https://shop.acropora.hu/pic?a=1&b=2"
    const result = rewriteImages(
      `<p><img src="https://shop.acropora.hu/pic?a=1&amp;b=2" alt=""></p>`,
      { [old]: NEW }
    )
    expect(result.kept).toBe(1)
  })
})

describe("splitCover", () => {
  const filler = (n: number) =>
    Array.from({ length: n }, (_v, k) => `<p>Szoveg ${k}</p>`).join("\n")

  it("a body that opens with an image paragraph gives the cover and loses the paragraph", () => {
    const { body, cover } = splitCover(
      `<p><img src="${NEW}" alt="Kep"></p><p>Szoveg</p>`
    )
    expect(cover).toEqual({ src: NEW, alt: "Kep" })
    expect(body).toBe("<p>Szoveg</p>")
  })

  /*
    THE 24 OLD PAGES NEVER OPEN WITH THE IMAGE: it is the 3rd to 5th block, after the title, byline and intro lines (measured 2026-12-05). WHAT
    TURNS IT RED: a cover rule that only looks at the first block (no page ever has a cover, so no og:image and no Article image); a window
    wider than the intro (a picture from the middle of the text becomes the cover); the cover left in the body (shown twice).
  */
  it("the first image-only paragraph within the first five blocks is the cover, and it leaves the body only", () => {
    const html = `${filler(3)}\n<p><img src="${NEW}" alt="Kep"></p>\n${filler(2)}`
    const { body, cover } = splitCover(html)
    expect(cover).toEqual({ src: NEW, alt: "Kep" })
    expect(body).toBe(`${filler(3)}\n${filler(2)}`)
    expect(body).not.toContain("<img")
  })

  it("an image in the sixth block or later stays where it is and gives no cover", () => {
    const html = `${filler(5)}\n<p><img src="${NEW}" alt="Kep"></p>`
    expect(splitCover(html)).toEqual({ body: html, cover: null })
  })

  it("a paragraph with text next to the image is not a cover", () => {
    const html = `<p><img src="${NEW}" alt="Kep"> es szoveg</p>`
    expect(splitCover(html).cover).toBeNull()
  })

  it("only the first of two image paragraphs in the window is the cover", () => {
    const second = "https://commerce-stage.acropora.hu/static/b.jpg"
    const html = `<p><img src="${NEW}" alt="A"></p>\n<p><img src="${second}" alt="B"></p>\n<p>Szoveg</p>`
    const { body, cover } = splitCover(html)
    expect(cover?.src).toBe(NEW)
    expect(body).toContain(second)
  })
})

describe("planRow: a PAGE has no cover", () => {
  it("an image in the window stays in the body of a PAGE, and the page gets no cover", () => {
    const plan = planRow(
      row({
        kind: "PAGE",
        handle: "rolunk",
        body_html: `<p><img src="${OLD}" alt="Banner"></p><p>Szoveg</p>`,
      }),
      { [OLD]: NEW }
    )
    expect(plan.cover).toBe(false)
    expect(plan.input.cover_image_url).toBeNull()
    expect(plan.input.body_html).toContain("<img")
  })
})

describe("planRow", () => {
  it("builds the service input: cover from the leading image, the title as the alt when the image has none", () => {
    const plan = planRow(
      row({ body_html: `<p><img src="${OLD}" alt=""></p><p>Szoveg</p>` }),
      { [OLD]: NEW }
    )
    expect(plan.input.cover_image_url).toBe(NEW)
    expect(plan.input.cover_image_alt).toBe("Mi is az az ICP teszt?")
    expect(plan.input.body_html).toBe("<p>Szoveg</p>")
    expect(plan.cover).toBe(true)
    expect(plan.images_kept).toBe(1)
  })

  it("with an empty map the body has no image and the page has no cover", () => {
    const plan = planRow(
      row({ body_html: `<p><img src="${OLD}" alt=""></p><p>Szoveg</p>` }),
      {}
    )
    expect(plan.input.cover_image_url).toBeNull()
    expect(plan.input.cover_image_alt).toBeNull()
    expect(plan.input.body_html).toBe("<p>Szoveg</p>")
    expect(plan.images_dropped).toBe(1)
  })

  it("refuses a dirty body before it can become input", () => {
    expect(() =>
      planRow(row({ body_html: "<p>a</p><script>x</script>" }), {})
    ).toThrow("script")
  })

  it("keeps the dates and the published flag as given", () => {
    const plan = planRow(
      row({ published_at: "2024-05-01T10:00:00.000Z", is_published: false }),
      {}
    )
    expect(plan.input.published_at?.toISOString()).toBe(
      "2024-05-01T10:00:00.000Z"
    )
    expect(plan.input.is_published).toBe(false)
  })
})

describe("planImport", () => {
  it("refuses a duplicate handle and a duplicate source key", () => {
    expect(() =>
      planImport([row(), row({ source_key: "/x", legacy_paths: ["/x"] })], {})
    ).toThrow("duplicate handle")
    expect(() => planImport([row(), row({ handle: "masik" })], {})).toThrow(
      "duplicate source_key"
    )
  })
})

describe("the committed import data", () => {
  it("is 24 rows (22 articles, cegtortenet, rolunk), each valid for the service and clean", () => {
    expect(IMPORT_ROWS).toHaveLength(24)
    expect(IMPORT_ROWS.filter((r) => r.kind === "ARTICLE")).toHaveLength(22)
    expect(
      IMPORT_ROWS.filter((r) => r.kind === "PAGE")
        .map((r) => r.handle)
        .sort()
    ).toEqual(["cegtortenet", "rolunk"])
    const plans = planImport(IMPORT_ROWS, {})
    for (const plan of plans)
      assertContentPageInput(plan.source_key, plan.input)
  })

  /*
    THE DATE LINE (2026-12-05): the old pages open with their date as a line of its own ("2025.04.23 14:57", the shop's local time). The extractor
    turns it into `published_at` and takes it out of the body. WHAT TURNS IT RED: a body that still opens with that line (the visitor would read a raw
    timestamp), a summary that is the date (it was, in the first load: the first paragraph), a page that lost its date, or a date outside the span
    of the old blog.
  */
  it("every row but the Rolunk page has its date as published_at, and no body or summary still holds the date line", () => {
    const dateLine = /^\d{4}\.\d{2}\.\d{2}\.?\s+\d{1,2}:\d{2}/
    const undated = IMPORT_ROWS.filter((r) => !r.published_at).map(
      (r) => r.handle
    )
    expect(undated).toEqual(["rolunk"])
    for (const r of IMPORT_ROWS) {
      expect(r.body_html.replace(/^<p>/, "")).not.toMatch(dateLine)
      expect(r.summary ?? "").not.toMatch(dateLine)
      if (r.published_at) {
        const at = new Date(r.published_at).getTime()
        expect(at).toBeGreaterThan(Date.UTC(2025, 0, 1))
        expect(at).toBeLessThan(Date.UTC(2026, 11, 5))
      }
    }
  })

  it("the summary is a description (at least 80 characters), not a subtitle", () => {
    for (const r of IMPORT_ROWS.filter((x) => x.kind === "ARTICLE"))
      expect((r.summary ?? "").length).toBeGreaterThanOrEqual(80)
  })

  /*
    THE COVERS OF THE REAL DATA (2026-12-05): every page has exactly one image, in its own paragraph, in the 2nd to 5th block; with the real image map the
    plan gives 23 covers, and the one page whose only image is the 22nd block (vizcsere-de-hogyan-csinaljam) has none. WHAT TURNS IT RED: a cover rule
    that no real page satisfies (the first version: 0 covers, so no og:image and no Article image), a cover that stays in the body too (the body must hold one image fewer than the page kept), a cover address
    that is not the uploaded copy.
  */
  it("with the real image map 21 of the 22 articles get a cover (no page does), and the cover is not in the body any more", () => {
    const plans = planImport(IMPORT_ROWS, IMAGE_MAP)
    const without = plans.filter((p) => !p.cover).map((p) => p.handle)
    expect(without.sort()).toEqual(
      ["cegtortenet", "rolunk", "vizcsere-de-hogyan-csinaljam"].sort()
    )
    for (const plan of plans.filter((p) => p.cover)) {
      expect(plan.input.cover_image_url).toMatch(
        /^https:\/\/commerce-stage\.acropora\.hu\/static\//
      )
      // exactly one image paragraph left the body (a page may use the same picture twice: then the other use stays)
      expect((plan.input.body_html.match(/<img\b/g) ?? []).length).toBe(
        plan.images_kept - 1
      )
      expect(plan.input.cover_image_alt?.trim().length).toBeGreaterThan(0)
    }
  })

  /*
    WHAT THE FACEBOOK PASTE LEFT BEHIND (nautilus 66832, measured 2026-12-05): the page's own name line, the title repeated, a "Vissza" link back to the
    old blog, and look-alike letters (U+1D400 to U+1D7FF) for bold and italic text. WHAT TURNS IT RED: a body that opens with the site-name line or ends with the
    Vissza paragraph (the new page has its own heading and back link), a title, summary, description or body that still carries the look-alike letters
    (search engines and screen readers read other characters than the ones shown; the italic ones are blank boxes on a phone), a summary that starts with
    the site name.
  */
  it("no body opens with the site name or ends with a Vissza link, and no text holds look-alike letters", () => {
    const lookAlike = /[\u{1D400}-\u{1D7FF}]/u
    for (const r of IMPORT_ROWS) {
      expect(r.body_html).not.toMatch(
        /^<p>\s*Acropora tengeri akvarisztika\s*<\/p>/
      )
      expect(r.body_html).not.toMatch(/Vissza<\/a><\/p>\s*$/)
      expect(
        (r.summary ?? "").startsWith("Acropora tengeri akvarisztika")
      ).toBe(false)
      for (const text of [r.title, r.summary, r.meta_description, r.body_html])
        expect(text ?? "").not.toMatch(lookAlike)
    }
  })

  /*
    THE TEXT AFTER THE LOOK-ALIKE FIX (nautilus 66856): the plain-text fields had "A tenger , ami minket e ́ ltet" (the accent alone between spaces: a tag
    edge turned into a space, and the combining accent was cut from its letter), small capitals that NFKC leaves alone (U+1D00 block, U+A731), and a Wingdings
    glyph in the private-use area (a blank box in every font). WHAT TURNS IT RED: any text that is not in composed form (a combining accent left), a small
    capital or private-use character, a title, summary or description with a space before a comma or a full stop.
  */
  it("every text is in composed form, without small capitals, private-use characters or a space before punctuation in the plain fields", () => {
    const lookAlike =
      /[\u1D00-\u1D2B\uA730\uA731\u0299\u0262\u029C\u026A\u029F\u0274\u0280\uE000-\uF8FF]/
    for (const r of IMPORT_ROWS) {
      for (const text of [
        r.title,
        r.summary,
        r.meta_description,
        r.body_html,
      ]) {
        expect(text ?? "").toBe((text ?? "").normalize("NFC"))
        expect(text ?? "").not.toMatch(lookAlike)
      }
      for (const text of [r.title, r.summary, r.meta_description])
        expect(text ?? "").not.toMatch(/\s[,.;:!?]/)
    }
    expect(IMPORT_ROWS.find((r) => r.handle === "cegtortenet")?.title).toBe(
      "A tenger, ami minket éltet"
    )
  })

  it("holds only images of the old shop's own host (the foreign ones are emoji the extractor turned into text)", () => {
    for (const r of IMPORT_ROWS)
      for (const image of r.images)
        expect(new URL(image.legacy_src).host).toBe("shop.acropora.hu")
  })

  it("every body holds real text (at least 100 characters once the tags are gone)", () => {
    for (const r of IMPORT_ROWS)
      expect(r.body_html.replace(/<[^>]*>/g, "").trim().length).toBeGreaterThan(
        100
      )
  })
})

/*
  THE "UNCHANGED" DECISION LOOKS AT EVERY FIELD THE IMPORT WRITES (barracuda, #942). WHAT TURNS IT RED: a stored page that differs only in the SEO
  description, the summary, the kind, the date, the cover alt or the legacy paths is called unchanged, so the apply skips it and the fix is lost
  (the legacy paths become redirects: losing them has a live effect).
*/
describe("importAction", () => {
  const input = planRow(
    row({ published_at: "2024-05-01T10:00:00.000Z" }),
    {}
  ).input
  const stored = (override: Partial<StoredPage> = {}): StoredPage => ({
    ...input,
    published_at: new Date("2024-05-01T10:00:00.000Z"),
    ...override,
  })

  it("no stored page is a create; an identical one is unchanged, the date as a Date or as ISO text", () => {
    expect(importAction(undefined, input)).toBe("create")
    expect(importAction(stored(), input)).toBe("unchanged")
    expect(
      importAction(stored({ published_at: "2024-05-01T10:00:00.000Z" }), input)
    ).toBe("unchanged")
  })

  it.each([
    ["meta_description", { meta_description: "mas" }],
    ["seo_title", { seo_title: "mas" }],
    ["summary", { summary: "mas" }],
    ["kind", { kind: "PAGE" as const }],
    ["cover_image_alt", { cover_image_alt: "mas" }],
    ["published_at", { published_at: new Date("2024-05-02T10:00:00.000Z") }],
    ["legacy_paths (a longer list)", { legacy_paths: ["/icp", "/masik"] }],
    [
      "legacy_paths (the same length, another path)",
      { legacy_paths: ["/masik"] },
    ],
    ["legacy_paths (none stored)", { legacy_paths: null }],
    ["is_published", { is_published: false }],
  ])("a stored page differing only in %s is an update", (_name, override) => {
    expect(importAction(stored(override as Partial<StoredPage>), input)).toBe(
      "update"
    )
  })

  it("the canonical text does not depend on the order the fields were built in", () => {
    const shuffled = {
      legacy_paths: input.legacy_paths,
      is_published: input.is_published,
      ...input,
    }
    expect(canonicalInput(shuffled)).toBe(canonicalInput(input))
  })
})

/*
  THE WAY BACK (acrobot 66883): `unpublish` hides the pages of THIS import and nothing else. WHAT TURNS IT RED: a page of another source (a record that is
  not from the import) getting hidden, an already hidden page counted (the confirm_rows would be wrong), or a published page of the import left out.
*/
describe("unpublishTargets", () => {
  const stored = [
    { id: "cpage_1", source_key: "/icp", is_published: true },
    { id: "cpage_2", source_key: "/feny", is_published: false },
    { id: "cpage_3", source_key: "/mas-forras", is_published: true },
  ]

  it("takes the published pages of the import, not a hidden one and not another source's", () => {
    expect(unpublishTargets(stored, ["/icp", "/feny"])).toEqual(["cpage_1"])
  })

  it("nothing published, or no stored page: nothing to do", () => {
    expect(unpublishTargets([stored[1]], ["/feny"])).toEqual([])
    expect(unpublishTargets([], ["/icp"])).toEqual([])
  })

  it("after an unpublish the apply sees the page as an update (the data publishes it again)", () => {
    const input = planRow(row(), {}).input
    const hidden = { ...input, is_published: false, published_at: null }
    expect(importAction(hidden, input)).toBe("update")
  })
})
