import { GET as storeList } from "../route"
import { GET as storeOne } from "../[handle]/route"

/*
  THE STORE CONTRACT (card d99794b8). What turns these red: the list carrying a body (22 articles in one answer), a draft listed or answered
  as a page, a `source_key` or `legacy_paths` or the publish flag reaching a visitor, the list not newest first, a `kind` filter ignored, an
  unknown or draft handle answered as 200.
*/
const row = (over: Record<string, unknown> = {}) => ({
  id: "cpage_1",
  kind: "ARTICLE",
  source_key: "/icp",
  handle: "mi-is-az-az-icp-teszt",
  title: "Mi is az az ICP teszt?",
  seo_title: null,
  meta_description: "Az ICP teszt.",
  summary: "Röviden.",
  body_html: "<p>A teljes szöveg.</p>",
  cover_image_url: null,
  cover_image_alt: null,
  published_at: new Date("2026-09-25T00:00:00Z"),
  is_published: true,
  legacy_paths: ["/icp"],
  updated_at: new Date("2026-12-05T10:00:00Z"),
  ...over,
})

describe("store content page routes", () => {
  const rows = [
    row(),
    row({
      id: "cpage_2",
      handle: "feny",
      title: "Fény",
      source_key: "/feny",
      published_at: new Date("2026-10-06T00:00:00Z"),
    }),
    row({
      id: "cpage_3",
      handle: "regi",
      title: "Régi",
      source_key: "/regi",
      published_at: null,
    }),
    row({
      id: "cpage_4",
      handle: "rolunk",
      kind: "PAGE",
      title: "Rólunk",
      source_key: "/rolunk",
      published_at: null,
    }),
    row({
      id: "cpage_5",
      handle: "vazlat",
      title: "Vázlat",
      source_key: "/vazlat",
      is_published: false,
    }),
  ]
  const scope = () => ({
    resolve: () => ({
      listContentPages: async (filter: {
        handle?: string
        kind?: string
        is_published?: boolean
      }) =>
        rows.filter(
          (r) =>
            (filter.handle === undefined || r.handle === filter.handle) &&
            (filter.kind === undefined || r.kind === filter.kind) &&
            (filter.is_published === undefined ||
              r.is_published === filter.is_published)
        ),
    }),
  })
  const response = () => {
    const res = {
      body: undefined as unknown,
      json: (b: unknown) => (res.body = b),
    }
    return res
  }
  const list = async (query: Record<string, unknown> = {}) => {
    const res = response()
    await storeList({ scope: scope(), query } as never, res as never)
    return (res.body as { content_pages: Record<string, unknown>[] })
      .content_pages
  }

  it("CP-STORE-LIST: only the published pages, newest first, the undated last, without a body", async () => {
    const pages = await list()
    expect(pages.map((p) => p.handle)).toEqual([
      "feny",
      "mi-is-az-az-icp-teszt",
      "regi",
      "rolunk",
    ])
    for (const page of pages) {
      for (const hidden of [
        "body_html",
        "source_key",
        "legacy_paths",
        "is_published",
        "id",
      ])
        expect(hidden in page).toBe(false)
    }
  })

  it("CP-STORE-KIND: ?kind=ARTICLE keeps the Tudástár list free of the plain pages", async () => {
    const pages = await list({ kind: "ARTICLE" })
    expect(pages.map((p) => p.handle)).toEqual([
      "feny",
      "mi-is-az-az-icp-teszt",
      "regi",
    ])
    expect((await list({ kind: "PAGE" })).map((p) => p.handle)).toEqual([
      "rolunk",
    ])
  })

  it("CP-STORE-ONE: a published page with its body and SEO fields; no old address, no flag", async () => {
    const res = response()
    await storeOne(
      { scope: scope(), params: { handle: "mi-is-az-az-icp-teszt" } } as never,
      res as never
    )
    const page = (res.body as { content_page: Record<string, unknown> })
      .content_page
    expect([page.title, page.body_html, page.meta_description]).toEqual([
      "Mi is az az ICP teszt?",
      "<p>A teljes szöveg.</p>",
      "Az ICP teszt.",
    ])
    for (const hidden of ["source_key", "legacy_paths", "is_published", "id"])
      expect(hidden in page).toBe(false)
  })

  it("CP-STORE-404: a draft and an unknown handle are the same 404", async () => {
    for (const handle of ["vazlat", "nincs-ilyen"])
      await expect(
        storeOne(
          { scope: scope(), params: { handle } } as never,
          response() as never
        )
      ).rejects.toMatchObject({ type: "not_found" })
  })
})
