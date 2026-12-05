import { assertContentPageInput } from "../../service"
import { IMPORT_ROWS } from "../data"
import {
  assertCleanBody,
  planImport,
  planRow,
  rewriteImages,
  splitCover,
  type ImportRow,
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
  it("a body that opens with an image paragraph gives the cover and loses the paragraph", () => {
    const { body, cover } = splitCover(
      `<p><img src="${NEW}" alt="Kep"></p><p>Szoveg</p>`
    )
    expect(cover).toEqual({ src: NEW, alt: "Kep" })
    expect(body).toBe("<p>Szoveg</p>")
  })

  it("an image deeper in the text stays where it is and gives no cover", () => {
    const html = `<p>Szoveg</p><p><img src="${NEW}" alt="Kep"></p>`
    expect(splitCover(html)).toEqual({ body: html, cover: null })
  })

  it("a paragraph with text next to the image is not a cover", () => {
    const html = `<p><img src="${NEW}" alt="Kep"> es szoveg</p>`
    expect(splitCover(html).cover).toBeNull()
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
