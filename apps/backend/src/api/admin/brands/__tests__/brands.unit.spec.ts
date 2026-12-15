import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { GET as storeList } from "../../../store/brands/route"
import { GET as storeOne } from "../../../store/brands/[handle]/route"
import { forStore } from "../helpers"
import { AdminPutBrand, AdminPutProductBrand } from "../validators"

/*
  THE CONTRACT (SEO P0 PR 11). What turns these red: a brand record accepted
  with a key missing or an unknown key; a handle with a slash (it is one URL
  segment, `/hu/marka/{handle}`); the store answering with the OS id; the store
  list offering a brand with no product; an unknown handle answered as 200.
*/
const record = (over: Record<string, unknown> = {}) => ({
  name: "Aquaforest",
  handle: "aquaforest",
  description: null,
  intro: "Bevezető.",
  seo_title: "Aquaforest termékek",
  meta_description: null,
  logo_url: null,
  website_url: "https://aquaforest.eu",
  ...over,
})

describe("AdminPutBrand", () => {
  const ok = (body: unknown) => AdminPutBrand.safeParse(body).success

  it("takes the OS projection's record", () => {
    expect(ok(record())).toBe(true)
  })

  it("refuses a missing key, an unknown key and a handle that is not one segment", () => {
    const { intro: _, ...missing } = record()
    expect(ok(missing)).toBe(false)
    expect(ok(record({ extra: 1 }))).toBe(false)
    expect(ok(record({ handle: "a/b" }))).toBe(false)
    expect(ok(record({ handle: "" }))).toBe(false)
    expect(ok(record({ website_url: "nem url" }))).toBe(false)
  })

  // THE TEMPLATE FIELDS (card 15b5ad54): optional, capped, https only, alt text, contrast
  it("takes the template fields, and an OS that sends none still passes", () => {
    expect(ok(record())).toBe(true)
    expect(
      ok(
        record({
          accent_color: "#6b2f8f",
          hero_image_url: "https://img.example/h.jpg",
          hero_image_mobile_url: null,
          tagline: "Egy mondat.",
          facts: [{ value: "2000", label: "alapítva" }],
          gallery: [{ url: "https://img.example/1.jpg", alt: "Labor" }],
          category_images: { "tengeri-so": "https://img.example/c.jpg" },
          show_tile_section: false,
        })
      )
    ).toBe(true)
  })

  it("refuses a weak or malformed colour, an http or missing-alt picture, too many facts or pictures, a long tagline", () => {
    expect(ok(record({ accent_color: "#ff9500" }))).toBe(false)
    expect(ok(record({ accent_color: "lila" }))).toBe(false)
    expect(ok(record({ hero_image_url: "http://img.example/h.jpg" }))).toBe(false)
    expect(ok(record({ gallery: [{ url: "https://img.example/1.jpg" }] }))).toBe(false)
    expect(ok(record({ gallery: [{ url: "https://img.example/1.jpg", alt: "" }] }))).toBe(false)
    const fact = { value: "1", label: "a" }
    expect(ok(record({ facts: [fact, fact, fact, fact, fact] }))).toBe(false)
    const pic = { url: "https://img.example/1.jpg", alt: "a" }
    expect(ok(record({ gallery: [pic, pic, pic, pic] }))).toBe(false)
    expect(ok(record({ tagline: "x".repeat(141) }))).toBe(false)
    expect(ok(record({ category_images: { a: "http://x.y/z.jpg" } }))).toBe(false)
  })

  it("the product link takes an OS id or null, nothing else", () => {
    const ok2 = (body: unknown) => AdminPutProductBrand.safeParse(body).success
    expect(ok2({ os_brand_id: "brand-1" })).toBe(true)
    expect(ok2({ os_brand_id: null })).toBe(true)
    expect(ok2({})).toBe(false)
    expect(ok2({ os_brand_id: "" })).toBe(false)
  })
})

describe("AdminPutBrand: images are the shop's own, and the maps are capped", () => {
  const ok = (body: unknown) => AdminPutBrand.safeParse(body).success
  const before = process.env.MEDUSA_FILE_BACKEND_URL
  afterEach(() => {
    if (before === undefined) delete process.env.MEDUSA_FILE_BACKEND_URL
    else process.env.MEDUSA_FILE_BACKEND_URL = before
  })

  it("with the file backend's address set, only an image under it passes (a foreign https host does not)", () => {
    process.env.MEDUSA_FILE_BACKEND_URL = "https://commerce.example/static"
    expect(ok(record({ hero_image_url: "https://commerce.example/static/h.jpg" }))).toBe(true)
    expect(ok(record({ gallery: [{ url: "https://commerce.example/static/g.jpg", alt: "Labor" }] }))).toBe(true)
    expect(ok(record({ hero_image_url: "https://img.evil.example/h.jpg" }))).toBe(false)
    expect(ok(record({ hero_image_url: "https://commerce.example/staticx/h.jpg" }))).toBe(false)
    expect(ok(record({ category_images: { so: "https://img.evil.example/c.jpg" } }))).toBe(false)
    expect(ok(record({ hero_image_mobile_url: "https://track.example/p.gif" }))).toBe(false)
    // a dot-dot path that leaves /static/ once the browser normalises it, and an encoded one
    expect(ok(record({ hero_image_url: "https://commerce.example/static/../admin/x.jpg" }))).toBe(false)
    expect(ok(record({ hero_image_url: "https://commerce.example/static/%2e%2e/admin/x.jpg" }))).toBe(false)
    expect(ok(record({ hero_image_url: "https://commerce.example:8443/static/h.jpg" }))).toBe(false)
    expect(ok(record({ hero_image_url: "https://commerce.example/static/a/../h.jpg" }))).toBe(true)
    // a srcset-shaped value is TWO addresses to a browser (a space and a comma): refused whole, in every picture place
    const srcset = "https://commerce.example/static/a.jpg 1x, https://evil.example/p.gif 2x"
    expect(ok(record({ hero_image_url: srcset }))).toBe(false)
    expect(ok(record({ hero_image_mobile_url: srcset }))).toBe(false)
    expect(ok(record({ gallery: [{ url: srcset, alt: "a" }] }))).toBe(false)
    expect(ok(record({ category_images: { so: srcset } }))).toBe(false)
    // a trailing newline is trimmed by the parser itself: what is STORED has no whitespace left
    const trimmed = AdminPutBrand.safeParse(record({ hero_image_url: "https://commerce.example/static/a.jpg\n" }))
    expect(trimmed.success && trimmed.data.hero_image_url).toBe("https://commerce.example/static/a.jpg")
  })

  it("category_images takes at most 50 categories", () => {
    delete process.env.MEDUSA_FILE_BACKEND_URL
    const map = (n: number) =>
      Object.fromEntries(Array.from({ length: n }, (_, i) => [`kat-${i}`, "https://img.example/c.jpg"]))
    expect(ok(record({ category_images: map(50) }))).toBe(true)
    expect(ok(record({ category_images: map(51) }))).toBe(false)
  })
})

describe("forStore: the template fields", () => {
  const base = { ...record(), os_brand_id: "x" }

  it("gives the template fields, with empty ones as empty (a list, a map, the tile switch on)", () => {
    const out = forStore(base)
    expect(out).toMatchObject({
      accent_color: null,
      hero_image_url: null,
      hero_image_mobile_url: null,
      tagline: null,
      facts: [],
      gallery: [],
      category_images: {},
      show_tile_section: true,
    })
    expect(out).not.toHaveProperty("os_brand_id")
  })

  it("passes a good colour (lower-cased), drops a weak one from the CSS's reach, keeps what it was given otherwise", () => {
    expect(forStore({ ...base, accent_color: "#6B2F8F" }).accent_color).toBe("#6b2f8f")
    expect(forStore({ ...base, accent_color: "#ff9500" }).accent_color).toBeNull()
    expect(forStore({ ...base, accent_color: "javascript:x" }).accent_color).toBeNull()
    const out = forStore({
      ...base,
      tagline: "Egy mondat.",
      facts: [{ value: "2000", label: "alapítva" }],
      gallery: [{ url: "https://img.example/1.jpg", alt: "Labor" }],
      category_images: { so: "https://img.example/c.jpg" },
      show_tile_section: false,
    })
    expect(out.tagline).toBe("Egy mondat.")
    expect(out.facts).toEqual([{ value: "2000", label: "alapítva" }])
    expect(out.gallery).toHaveLength(1)
    expect(out.category_images).toEqual({ so: "https://img.example/c.jpg" })
    expect(out.show_tile_section).toBe(false)
  })

  it("a broken stored shape (a map where a list belongs) does not reach the page", () => {
    const out = forStore({ ...base, facts: { a: 1 }, gallery: "x", category_images: ["a"] })
    expect(out.facts).toEqual([])
    expect(out.gallery).toEqual([])
    expect(out.category_images).toEqual({})
  })
})

describe("store brand routes", () => {
  const scope = (data: {
    brands: (ReturnType<typeof record> & { os_brand_id: string })[]
    links: { os_brand_id: string }[]
    collections?: { handle: string; external_id: string | null }[]
  }) => ({
    resolve: (key: string) =>
      key === ContainerRegistrationKeys.LOGGER
        ? { warn: () => undefined }
        : key === Modules.PRODUCT
        ? {
            listProductCollections: async (filter: {
              external_id?: string
              handle?: string
            }) =>
              (data.collections ?? []).filter((c) =>
                filter.external_id !== undefined
                  ? c.external_id === filter.external_id
                  : filter.handle !== undefined
                    ? c.handle === filter.handle
                    : true
              ),
          }
        : brandService(data),
  })
  const brandService = (data: {
    brands: (ReturnType<typeof record> & { os_brand_id: string })[]
    links: { os_brand_id: string }[]
  }) => ({
      listProductBrands: async (filter?: { os_brand_id?: string }) =>
        filter?.os_brand_id
          ? data.links.filter((l) => l.os_brand_id === filter.os_brand_id)
          : data.links,
      listBrands: async (filter: {
        os_brand_id?: string[]
        handle?: string
      }) =>
        data.brands.filter((b) =>
          filter.handle !== undefined
            ? b.handle === filter.handle
            : (filter.os_brand_id ?? []).includes(b.os_brand_id)
        ),
  })
  const response = () => {
    const res = { body: undefined as unknown, json: (b: unknown) => (res.body = b) }
    return res
  }
  const data = {
    brands: [
      { ...record(), os_brand_id: "os_1" },
      { ...record({ handle: "ures", name: "Üres" }), os_brand_id: "os_2" },
    ],
    links: [{ os_brand_id: "os_1" }, { os_brand_id: "os_1" }],
    // paired by the brand's own handle (the storefront's fallback pairing)
    collections: [{ handle: "aquaforest", external_id: null }],
  }

  it("lists only brands with a product, without the OS id", async () => {
    const res = response()
    await storeList({ scope: scope(data) } as never, res as never)
    const { brands } = res.body as { brands: Record<string, unknown>[] }
    expect(brands.map((b) => b.handle)).toEqual(["aquaforest"])
    expect(brands[0]).not.toHaveProperty("os_brand_id")
  })

  /*
    Review #538 A. The module service does not page without `take` in Medusa
    2.20.1 (build-query.js:13), so the route must pass none: a `take` would cut
    the sitemap's list silently. Red if either call gets a `take`, or if a
    brand past the 15th goes missing.
  */
  it("returns every brand past 15, and asks without a take", async () => {
    const configs: unknown[] = []
    const many = Array.from({ length: 20 }, (_, i) => ({
      ...record({ handle: `marka-${String(i).padStart(2, "0")}` }),
      os_brand_id: `os_${i}`,
    }))
    const res = response()
    await storeList(
      {
        scope: {
          resolve: () => ({
            warn: () => undefined,
            listProductCollections: async () =>
              many.map((b) => ({ handle: b.handle, external_id: null })),
            listProductBrands: async (_: unknown, config: unknown) => {
              configs.push(config)
              return many.map((b) => ({ os_brand_id: b.os_brand_id }))
            },
            listBrands: async (
              filter: { os_brand_id: string[] },
              config: unknown
            ) => {
              configs.push(config)
              return many.filter((b) => filter.os_brand_id.includes(b.os_brand_id))
            },
          }),
        },
      } as never,
      res as never
    )
    expect((res.body as { brands: unknown[] }).brands).toHaveLength(20)
    expect(configs).toHaveLength(2)
    for (const config of configs) expect(config).not.toHaveProperty("take")
  })

  /*
    t11 (barracuda #1678 B): a hidden brand's record stays in the module, but
    with no product behind it the page is a 404, as in the sitemap list.
  */
  it("a brand with no product behind it is a 404, like the sitemap list", async () => {
    await expect(
      storeOne(
        { scope: scope(data), params: { handle: "ures" } } as never,
        response() as never
      )
    ).rejects.toThrow(/was not found/)
  })

  it("answers one brand by handle, and 404 for an unknown one", async () => {
    const res = response()
    await storeOne(
      { scope: scope(data), params: { handle: "aquaforest" } } as never,
      res as never
    )
    expect((res.body as { brand: { seo_title: string } }).brand.seo_title).toBe(
      "Aquaforest termékek"
    )
    await expect(
      storeOne(
        { scope: scope(data), params: { handle: "nincs" } } as never,
        response() as never
      )
    ).rejects.toThrow(/was not found/)
  })

  /*
    t12 (kirakat, 2026-10-30): the brand page lists its products from the
    collection, and the collection is paired by the OS id. A collection made
    before a slug change keeps its old handle (`aqua-medic` for the brand
    `aquamedic`), so the page cannot take the brand's handle for it.
  */
  it("names the brand's collection by the OS id, whatever its handle is", async () => {
    const res = response()
    await storeOne(
      {
        scope: scope({
          ...data,
          collections: [
            { handle: "mas", external_id: "os_2" },
            { handle: "aquaforest-regi", external_id: "os_1" },
          ],
        }),
        params: { handle: "aquaforest" },
      } as never,
      res as never
    )
    expect(
      (res.body as { brand: { collection_handle: string | null } }).brand
        .collection_handle
    ).toBe("aquaforest-regi")
  })

  /*
    2026-11-19 (test shop: 45 of 105 listed brands answered 404 on the page): the
    page lists from the collection, so a brand with products and no collection
    is a 404 here, and the list does not offer it (see `store/brands/__tests__`).
  */
  it("a brand whose collection is missing is a 404, not a null handle", async () => {
    await expect(
      storeOne(
        {
          scope: scope({ ...data, collections: [] }),
          params: { handle: "aquaforest" },
        } as never,
        response() as never
      )
    ).rejects.toThrow(/has no collection/)
  })
})
