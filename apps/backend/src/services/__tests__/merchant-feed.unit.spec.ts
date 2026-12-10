import {
  availabilityOf,
  feedAvailability,
  toMerchantItem,
  validGtin,
  variantGtin,
  type MerchantFeedContext,
  type MerchantFeedProduct,
  type MerchantFeedVariant,
} from "../merchant-feed-item"
import {
  DEFAULT_FEED_EXCLUDED_CATEGORY_HANDLES,
  MerchantFeedConfigError,
  backorderLeadTimeDays,
  excludedCategoryHandlesFrom,
  loadMerchantItems,
} from "../merchant-feed-loader"
import { feedCache } from "../merchant-feed-cache"
import { escapeXml, merchantFeedXml } from "../merchant-feed-xml"
import { toMetaCatalogItem } from "../meta-catalog-item"

/*
  THE MERCHANT FEED (SEO P1-13). What turns these red: a feed item claiming
  more than the product page (a price or availability the page does not show,
  a GTIN with a bad check digit, a used item as new); an item Google would
  reject going out (no image, no id, no price); a product outside the shop's
  sales channel or not published in the feed; an XML that breaks on a
  character in a product name.
*/

const variant = (over: Partial<MerchantFeedVariant> = {}): MerchantFeedVariant => ({
  id: "variant_1",
  sku: "KZ-AMINO-100",
  ean: null,
  upc: null,
  weight: null,
  manage_inventory: true,
  allow_backorder: false,
  options: [],
  calculated_price: {
    calculated_amount: 12990,
    original_amount: 12990,
    currency_code: "huf",
  },
  ...over,
})

const product = (over: Partial<MerchantFeedProduct> = {}): MerchantFeedProduct => ({
  id: "prod_1",
  handle: "kz-amino-acid-high-concentrate-100-ml",
  title: "KZ Amino Acid High Concentrate 100 ml",
  description: "<p>Aminosav &amp; vitamin</p>",
  thumbnail: "https://cdn.example/kz-1.jpg",
  images: [{ url: "https://cdn.example/kz-1.jpg" }, { url: "https://cdn.example/kz-2.jpg" }],
  collection: { title: "Korallen-Zucht" },
  categories: [{ id: "cat_child" }],
  metadata: null,
  variants: [variant()],
  ...over,
})

const context = (over: Partial<MerchantFeedContext> = {}): MerchantFeedContext => ({
  storefrontUrl: "https://teszt.acropora.example",
  availability: { variant_1: 3 },
  brands: {},
  categories: {
    cat_root: { name: "Vegyszerek", parentId: null },
    cat_child: { name: "Nyomelemek", parentId: "cat_root" },
    cat_used: { name: "Használt eszközök", parentId: null },
    cat_used_pumps: { name: "Szivattyúk", parentId: "cat_used" },
    cat_used_pumps_dc: { name: "DC szivattyúk", parentId: "cat_used_pumps" },
  },
  backorderLeadTimeDays: null,
  now: new Date("2026-11-19T01:00:00Z"),
  ...over,
})

describe("toMerchantItem", () => {
  it("MF-ITEM: one variant, the page's link, price, images and path", () => {
    const item = toMerchantItem(product(), variant(), context())
    expect(item).toEqual({
      id: "KZ-AMINO-100",
      title: "KZ Amino Acid High Concentrate 100 ml",
      // the name carries exactly one clear quantity (audit P1/3, unit-price.ts)
      unit_pricing_measure: "100ml",
      description: "Aminosav & vitamin",
      link: "https://teszt.acropora.example/hu/termek/kz-amino-acid-high-concentrate-100-ml",
      image_link: "https://cdn.example/kz-1.jpg",
      additional_image_link: ["https://cdn.example/kz-2.jpg"],
      price: "12990.00 HUF",
      availability: "in_stock",
      condition: "new",
      brand: "Korallen-Zucht",
      identifier_exists: "no",
      product_type: "Vegyszerek > Nyomelemek",
    })
  })

  it("MF-SALE: a lower calculated price is the sale price, the original the price", () => {
    const item = toMerchantItem(
      product(),
      variant({
        calculated_price: {
          calculated_amount: 9990,
          original_amount: 12990,
          currency_code: "huf",
        },
      }),
      context()
    )
    expect(item?.price).toBe("12990.00 HUF")
    expect(item?.sale_price).toBe("9990.00 HUF")
  })

  it("MF-SKIP: no sku, no image or no price leaves the variant out", () => {
    expect(toMerchantItem(product(), variant({ sku: " " }), context())).toBeNull()
    expect(
      toMerchantItem(product({ thumbnail: null, images: [] }), variant(), context())
    ).toBeNull()
    expect(
      toMerchantItem(product(), variant({ calculated_price: null }), context())
    ).toBeNull()
  })

  /*
    t13 (card cc404355): a product with its own robots noindex stays out of
    the feed. What turns it red: the feed offering a page we tell search
    engines not to index; or a seo_robots without noindex leaving it out.
  */
  it("MF-NOINDEX: a product's own noindex leaves it out, any other robots value does not", () => {
    expect(
      toMerchantItem(
        product({ metadata: { seo_robots: "noindex, nofollow" } }),
        variant(),
        context()
      )
    ).toBeNull()
    // `none` is noindex + nofollow in the robots standard (barracuda #548)
    expect(
      toMerchantItem(product({ metadata: { seo_robots: "None" } }), variant(), context())
    ).toBeNull()
    expect(
      toMerchantItem(
        product({ metadata: { seo_robots: "index, follow" } }),
        variant(),
        context()
      )
    ).not.toBeNull()
  })

  it("MF-GROUP: a multi-variant product groups by handle and names the option", () => {
    const second = variant({ id: "variant_2", sku: "KZ-AMINO-250", options: [{ value: "250 ml" }] })
    const item = toMerchantItem(
      product({ variants: [variant(), second] }),
      second,
      context({ availability: { variant_2: 1 } })
    )
    expect(item?.item_group_id).toBe("kz-amino-acid-high-concentrate-100-ml")
    expect(item?.title).toBe("KZ Amino Acid High Concentrate 100 ml (250 ml)")
    expect(toMerchantItem(product(), variant(), context())?.item_group_id).toBeUndefined()
  })

  it("MF-BRAND: the brand module wins over the collection", () => {
    const item = toMerchantItem(product(), variant(), context({ brands: { prod_1: "KZ" } }))
    expect(item?.brand).toBe("KZ")
    expect(
      toMerchantItem(product({ collection: null }), variant(), context())?.brand
    ).toBeUndefined()
  })

  // the page's JSON-LD takes the same order (storefront `markaNev`, audit S4): the same cases stand there
  it("MF-BRAND-TRIM: without the module the collection title is the brand, trimmed; a blank one is no brand", () => {
    const padded = toMerchantItem(product({ collection: { title: "  Korallen-Zucht " } }), variant(), context())
    expect(padded?.brand).toBe("Korallen-Zucht")
    const blank = toMerchantItem(product({ collection: { title: "   " } }), variant(), context())
    expect(blank?.brand).toBeUndefined()
    const none = toMerchantItem(product({ collection: { title: null } }), variant(), context())
    expect(none?.brand).toBeUndefined()
  })

  it("MF-GTIN: a valid ean or upc is the gtin; a bad one is no identifier", () => {
    const withEan = toMerchantItem(product(), variant({ ean: "4006381333931" }), context())
    expect(withEan?.gtin).toBe("4006381333931")
    expect(withEan?.identifier_exists).toBeUndefined()
    const badEan = toMerchantItem(product(), variant({ ean: "4006381333932" }), context())
    expect(badEan?.gtin).toBeUndefined()
    expect(badEan?.identifier_exists).toBe("no")
    expect(variantGtin({ ean: "4006381333932", upc: "036000291452" })).toBe("036000291452")
  })

  it("MF-USED: a product under a used category is used", () => {
    const item = toMerchantItem(
      product({ categories: [{ id: "cat_used" }] }),
      variant(),
      context()
    )
    expect(item?.condition).toBe("used")
  })

  it("MF-LONGEST: the storefront's path, the longest chain, not the primary category", () => {
    // the page's breadcrumb (`besorolasUt`) takes the longest chain, so a
    // shorter used category does not make the item used here either
    const shorterUsed = toMerchantItem(
      product({
        categories: [{ id: "cat_used" }, { id: "cat_child" }],
        metadata: { primary_category_id: "cat_used" },
      }),
      variant(),
      context()
    )
    expect(shorterUsed?.product_type).toBe("Vegyszerek > Nyomelemek")
    expect(shorterUsed?.condition).toBe("new")
    const longerUsed = toMerchantItem(
      product({ categories: [{ id: "cat_child" }, { id: "cat_used_pumps_dc" }] }),
      variant(),
      context()
    )
    expect(longerUsed?.product_type).toBe("Használt eszközök > Szivattyúk > DC szivattyúk")
    expect(longerUsed?.condition).toBe("used")
  })

  it("MF-HIDDEN: a category missing from the tree (internal, inactive) is no path", () => {
    expect(
      toMerchantItem(product({ categories: [{ id: "cat_internal" }] }), variant(), context())
        ?.product_type
    ).toBeUndefined()
  })

  it("MF-WEIGHT: a weight in grams is the shipping weight", () => {
    expect(
      toMerchantItem(product(), variant({ weight: 250 }), context())?.shipping_weight
    ).toBe("250 g")
  })
})

describe("availabilityOf", () => {
  it("MF-AVAIL: the storefront's inStock rule, the backorder named", () => {
    expect(availabilityOf({ manage_inventory: true, allow_backorder: false }, 2)).toBe("in_stock")
    expect(availabilityOf({ manage_inventory: false, allow_backorder: false }, 0)).toBe("in_stock")
    expect(availabilityOf({ manage_inventory: true, allow_backorder: true }, 0)).toBe("backorder")
    expect(availabilityOf({ manage_inventory: true, allow_backorder: false }, 0)).toBe("out_of_stock")
  })
})

describe("feedAvailability", () => {
  /*
    A BACKORDERABLE ITEM IN THE FEED (card 69d18bff). WHAT TURNS RED: a `backorder` without the
    `availability_date` Google requires; an unset lead time inventing a date; in stock or out of stock touched.
  */
  const now = new Date("2026-11-19T01:00:00Z")
  it("MF-BACKORDER: without a lead time a backorderable item is out of stock, with one it is a backorder and its day", () => {
    expect(feedAvailability("backorder", { backorderLeadTimeDays: null, now })).toEqual({
      availability: "out_of_stock",
    })
    expect(feedAvailability("backorder", { backorderLeadTimeDays: 7, now })).toEqual({
      availability: "backorder",
      availability_date: "2026-11-26T00:00Z",
    })
    expect(feedAvailability("in_stock", { backorderLeadTimeDays: 7, now })).toEqual({
      availability: "in_stock",
    })
    expect(feedAvailability("out_of_stock", { backorderLeadTimeDays: 7, now })).toEqual({
      availability: "out_of_stock",
    })
  })

  it("MF-BACKORDER-ITEM: the item carries it, and the XML writes the date", () => {
    const zero = context({ availability: { variant_1: 0 } })
    const backorderable = variant({ allow_backorder: true })
    expect(toMerchantItem(product(), backorderable, zero)?.availability).toBe("out_of_stock")
    expect(toMerchantItem(product(), backorderable, zero)?.availability_date).toBeUndefined()
    const set = toMerchantItem(product(), backorderable, { ...zero, backorderLeadTimeDays: 7 })!
    expect([set.availability, set.availability_date]).toEqual(["backorder", "2026-11-26T00:00Z"])
    expect(merchantFeedXml([set], { title: "t", link: "l", description: "d" })).toContain(
      "<g:availability_date>2026-11-26T00:00Z</g:availability_date>"
    )
  })

  it("MF-LEADTIME: the setting read as days, unset as null, a bad stored value refused", async () => {
    const reader = (value: unknown) => ({
      listCommerceSettings: async (filters: { key: string }) =>
        filters.key === "feed_backorder_lead_time_days"
          ? [{ key: filters.key, value }]
          : [],
    })
    expect(await backorderLeadTimeDays({ listCommerceSettings: async () => [] })).toBeNull()
    expect(await backorderLeadTimeDays(reader("7"))).toBe(7)
    // a bad stored value is a configuration error (the route's 503, naming the setting), not a bare 500
    await expect(backorderLeadTimeDays(reader("0"))).rejects.toThrow(MerchantFeedConfigError)
    await expect(backorderLeadTimeDays(reader("0"))).rejects.toThrow(
      /feed_backorder_lead_time_days is not usable: .*1 to 365/
    )
    await expect(backorderLeadTimeDays(reader("2.5"))).rejects.toThrow(MerchantFeedConfigError)
  })
})

describe("validGtin", () => {
  it("MF-CHECKDIGIT: the GS1 check digit on 8, 12, 13 and 14 digits", () => {
    for (const code of ["96385074", "036000291452", "4006381333931", "10012345678902"])
      expect(validGtin(code)).toBe(true)
    for (const code of ["96385075", "4006381333932", "123", "40063813339a1"])
      expect(validGtin(code)).toBe(false)
  })
})

describe("merchantFeedXml", () => {
  it("MF-XML: RSS with the g: namespace, repeated images, escaped text", () => {
    const item = toMerchantItem(
      product({ title: 'Tunze <Turbelle> & "nano"' }),
      variant(),
      context()
    )!
    const xml = merchantFeedXml([item], {
      title: "Acropora",
      link: "https://teszt.acropora.example/hu",
      description: "Acropora termékek",
    })
    expect(xml).toContain('xmlns:g="http://base.google.com/ns/1.0"')
    expect(xml).toContain("<g:title>Tunze &lt;Turbelle&gt; &amp; &quot;nano&quot;</g:title>")
    expect(xml).toContain("<g:additional_image_link>https://cdn.example/kz-2.jpg</g:additional_image_link>")
    expect(xml).toContain("<g:price>12990.00 HUF</g:price>")
    expect(xml.match(/<item>/g)).toHaveLength(1)
  })

  it("MF-CONTROL: control characters that XML cannot carry are dropped", () => {
    expect(escapeXml("a\u0007b\tc")).toBe("ab\tc")
  })
})

describe("loadMerchantItems", () => {
  const fakeQuery = (products: unknown[]) => {
    const calls: { entity: string; filters?: unknown; pagination?: unknown }[] = []
    const query = {
      graph: async (args: { entity: string; filters?: unknown; pagination?: { skip: number } }) => {
        calls.push({ entity: args.entity, filters: args.filters, pagination: args.pagination })
        if (args.entity === "store")
          return { data: [{ default_region_id: "reg_hu", default_sales_channel_id: "sc_shop" }] }
        if (args.entity === "region") return { data: [{ id: "reg_hu", currency_code: "huf" }] }
        if (args.entity === "product_category")
          return { data: [{ id: "cat_child", name: "Nyomelemek", parent_category_id: null }] }
        if (args.entity === "product")
          return { data: (args.pagination?.skip ?? 0) === 0 ? products : [] }
        // getVariantAvailability's own reads: no inventory links, no locations
        return { data: [] }
      },
    }
    return { query, calls }
  }
  const brands = {
    listProductBrands: async () => [{ product_id: "prod_1", os_brand_id: "os_kz" }],
    listBrands: async () => [{ os_brand_id: "os_kz", name: "KZ" }],
  }
  const noSettings = { listCommerceSettings: async () => [] }

  it("MF-LOAD: only the default channel's products, priced, with the brand module's name", async () => {
    const { query, calls } = fakeQuery([
      { ...product(), sales_channels: [{ id: "sc_shop" }] },
      { ...product({ id: "prod_2", variants: [variant({ id: "variant_9", sku: "OTHER" })] }), sales_channels: [{ id: "sc_pos" }] },
    ])
    const items = await loadMerchantItems(
      { query: query as never, brands, settings: noSettings },
      { storefrontUrl: "https://teszt.acropora.example/" }
    )
    expect(items.map((i) => i.id)).toEqual(["KZ-AMINO-100"])
    expect(items[0].brand).toBe("KZ")
    expect(items[0].link.startsWith("https://teszt.acropora.example/hu/termek/")).toBe(true)
    expect(calls.find((c) => c.entity === "product")?.filters).toEqual({ status: "published" })
  })

  it("MF-LOAD-EXCLUDE: the tree's handles reach the rule, and the left-out count goes to the log", async () => {
    const query = {
      graph: async (args: { entity: string; pagination?: { skip: number } }) => {
        if (args.entity === "store")
          return { data: [{ default_region_id: "reg_hu", default_sales_channel_id: "sc_shop" }] }
        if (args.entity === "region") return { data: [{ id: "reg_hu", currency_code: "huf" }] }
        if (args.entity === "product_category")
          return {
            data: [
              { id: "cat_child", name: "Nyomelemek", handle: "nyomelemek", parent_category_id: null },
              { id: "cat_fish", name: "Halak", handle: "halak", parent_category_id: null },
            ],
          }
        if (args.entity === "product")
          return {
            data:
              (args.pagination?.skip ?? 0) === 0
                ? [
                    { ...product(), sales_channels: [{ id: "sc_shop" }] },
                    {
                      ...product({ id: "prod_fish", categories: [{ id: "cat_fish" }], variants: [variant({ id: "variant_f", sku: "FISH" })] }),
                      sales_channels: [{ id: "sc_shop" }],
                    },
                  ]
                : [],
          }
        return { data: [] }
      },
    }
    const logged: string[] = []
    const items = await loadMerchantItems(
      { query: query as never, brands, settings: noSettings, logger: { info: (m: string) => logged.push(m) } },
      { storefrontUrl: "https://teszt.acropora.example", excludedCategoryHandles: ["halak"] }
    )
    expect(items.map((i) => i.id)).toEqual(["KZ-AMINO-100"])
    expect(logged).toEqual(["merchant feed: 1 products left out by the excluded categories (halak)"])
  })

  /** A shop whose fish sits only under a HIDDEN sub-category of "Halak": the buyer-facing tree does not show it. */
  const hiddenFishQuery = () => ({
    graph: async (args: { entity: string; filters?: Record<string, unknown>; pagination?: { skip: number } }) => {
      if (args.entity === "store")
        return { data: [{ default_region_id: "reg_hu", default_sales_channel_id: "sc_shop" }] }
      if (args.entity === "region") return { data: [{ id: "reg_hu", currency_code: "huf" }] }
      if (args.entity === "product_category") {
        const visible = [
          { id: "cat_child", name: "Nyomelemek", handle: "nyomelemek", parent_category_id: null },
          { id: "cat_fish", name: "Halak", handle: "halak", parent_category_id: null },
        ]
        const hidden = [{ id: "cat_hidden", name: "Rejtett", handle: "rejtett", parent_category_id: "cat_fish" }]
        // the buyer-facing read filters internal and inactive out; the exclusion's read does not
        return { data: args.filters?.is_internal === false ? visible : [...visible, ...hidden] }
      }
      if (args.entity === "product")
        return {
          data:
            (args.pagination?.skip ?? 0) === 0
              ? [
                  { ...product(), sales_channels: [{ id: "sc_shop" }] },
                  {
                    ...product({ id: "prod_fish", categories: [{ id: "cat_hidden" }], variants: [variant({ id: "variant_f", sku: "FISH" })] }),
                    sales_channels: [{ id: "sc_shop" }],
                  },
                ]
              : [],
        }
      return { data: [] }
    },
  })

  it("MF-EXCLUDE-HIDDEN: a fish under a hidden sub-category of an excluded root is still left out (barracuda, #832)", async () => {
    const items = await loadMerchantItems(
      { query: hiddenFishQuery() as never, brands, settings: noSettings },
      { storefrontUrl: "https://teszt.acropora.example", excludedCategoryHandles: ["halak"] }
    )
    expect(items.map((i) => i.id)).toEqual(["KZ-AMINO-100"])
  })

  it("MF-EXCLUDE-UNKNOWN: an excluded handle the shop does not have stops the feed, not the exclusion", async () => {
    await expect(
      loadMerchantItems(
        { query: hiddenFishQuery() as never, brands, settings: noSettings },
        { storefrontUrl: "https://teszt.acropora.example", excludedCategoryHandles: ["halak", "korralok"] }
      )
    ).rejects.toThrow(MerchantFeedConfigError)
    await expect(
      loadMerchantItems(
        { query: hiddenFishQuery() as never, brands, settings: noSettings },
        { storefrontUrl: "https://teszt.acropora.example", excludedCategoryHandles: ["korralok"] }
      )
    ).rejects.toThrow(/korralok/)
  })

  it("MF-ORDER: paging has a total order, the id breaking created_at ties", async () => {
    const { query, calls } = fakeQuery([])
    await loadMerchantItems(
      { query: query as never, brands, settings: noSettings },
      { storefrontUrl: "https://teszt.acropora.example" }
    )
    expect(calls.find((c) => c.entity === "product")?.pagination).toEqual({
      skip: 0,
      take: 200,
      order: { created_at: "ASC", id: "ASC" },
    })
  })

  it("MF-CATEGORIES: only active, public categories, as the Store API gives them", async () => {
    const { query, calls } = fakeQuery([])
    await loadMerchantItems(
      { query: query as never, brands, settings: noSettings },
      { storefrontUrl: "https://teszt.acropora.example" }
    )
    expect(calls.find((c) => c.entity === "product_category")?.filters).toEqual({
      is_active: true,
      is_internal: false,
    })
  })

  it("MF-NOURL: without a storefront URL the feed refuses instead of relative links", async () => {
    const { query } = fakeQuery([])
    await expect(
      loadMerchantItems({ query: query as never, brands, settings: noSettings }, { storefrontUrl: "" })
    ).rejects.toBeInstanceOf(MerchantFeedConfigError)
  })
})

describe("feedCache", () => {
  it("MF-CACHE: one build per window, shared while running, a failure not kept", async () => {
    let clock = 0
    let builds = 0
    const cached = feedCache(1000, () => clock)
    const build = async () => `feed-${++builds}`
    expect(await Promise.all([cached(build), cached(build)])).toEqual(["feed-1", "feed-1"])
    clock = 999
    expect(await cached(build)).toBe("feed-1")
    clock = 1000
    expect(await cached(build)).toBe("feed-2")
    clock = 5000
    await expect(cached(async () => Promise.reject(new Error("db down")))).rejects.toThrow("db down")
    expect(await cached(build)).toBe("feed-3")
  })
})

describe("toMetaCatalogItem", () => {
  /*
    THE META CATALOG (card 87f351a3). WHAT TURNS RED: Meta gets Google's underscore values; a backorderable item at
    zero stock goes to Meta as out of stock (the page sells it, and until the stocktake a zero is not sold out); a
    Google-only field reaches Meta; the Google feed loses its own rule when the Meta one is added.
  */
  const zero = context({ availability: { variant_1: 0 } })
  const backorderable = variant({ allow_backorder: true })

  it("MF-META-AVAIL: Meta's words, and a backorderable zero is available for order", () => {
    expect(toMetaCatalogItem(toMerchantItem(product(), variant(), context())!).availability).toBe("in stock")
    expect(toMetaCatalogItem(toMerchantItem(product(), variant(), zero)!).availability).toBe("out of stock")
    const kept = toMerchantItem(product(), backorderable, { ...zero, keepBackorder: true })!
    expect([kept.availability, kept.availability_date]).toEqual(["backorder", undefined])
    expect(toMetaCatalogItem(kept).availability).toBe("available for order")
    // the Google feed keeps its rule: without a lead time the same item is out of stock there
    expect(toMerchantItem(product(), backorderable, zero)!.availability).toBe("out_of_stock")
  })

  it("MF-META-FIELDS: the page's price, sale price, brand and gtin go; the Google-only fields do not", () => {
    const item = toMerchantItem(
      product({ collection: null }),
      variant({
        ean: "4011130379627",
        weight: 250,
        calculated_price: { calculated_amount: 8600, original_amount: 9990, currency_code: "huf" },
      }),
      context({ brands: { prod_1: "Modern Reef" } })
    )!
    const meta = toMetaCatalogItem(item)
    expect([meta.price, meta.sale_price, meta.brand, meta.gtin]).toEqual([
      "9990.00 HUF",
      "8600.00 HUF",
      "Modern Reef",
      "4011130379627",
    ])
    const xml = merchantFeedXml([meta], { title: "t", link: "l", description: "d" })
    expect(xml).toContain("<g:availability>in stock</g:availability>")
    for (const google of ["availability_date", "identifier_exists", "unit_pricing_measure", "shipping_weight"])
      expect(xml).not.toContain(`<g:${google}>`)
  })
})

describe("the excluded categories", () => {
  /*
    THE LIVE ANIMALS STAY OUT OF BOTH FEEDS (card 87f351a3; acrobot 56923). WHAT TURNS RED: a fish filed only under a
    sub-category goes out; a product outside the excluded tree is left out; the default is not the three livestock
    roots; "none" does not switch it off; an override is not read.
  */
  const tree = context({
    categories: {
      cat_fish: { name: "Halak", parentId: null, handle: "halak" },
      cat_clown: { name: "Bohóchalak", parentId: "cat_fish", handle: "bohochalak" },
      cat_root: { name: "Vegyszerek", parentId: null, handle: "vegyszerek" },
      cat_child: { name: "Nyomelemek", parentId: "cat_root", handle: "nyomelemek" },
    },
    excludedCategoryHandles: new Set(DEFAULT_FEED_EXCLUDED_CATEGORY_HANDLES),
  })

  it("MF-EXCLUDE: a product under an excluded root, at any depth, is left out; the rest goes", () => {
    expect(toMerchantItem(product({ categories: [{ id: "cat_clown" }] }), variant(), tree)).toBeNull()
    expect(toMerchantItem(product({ categories: [{ id: "cat_child" }] }), variant(), tree)?.id).toBe("KZ-AMINO-100")
    // one excluded category among several is enough
    expect(toMerchantItem(product({ categories: [{ id: "cat_child" }, { id: "cat_fish" }] }), variant(), tree)).toBeNull()
    // without the setting nothing is left out for its category
    expect(
      toMerchantItem(product({ categories: [{ id: "cat_clown" }] }), variant(), { ...tree, excludedCategoryHandles: undefined })?.id
    ).toBe("KZ-AMINO-100")
  })

  it("MF-EXCLUDE-SETTING: the three livestock roots by default, an override, and none", () => {
    expect(excludedCategoryHandlesFrom({})).toEqual(["halak", "korallok", "gerinctelenek"])
    expect(excludedCategoryHandlesFrom({ MERCHANT_FEED_EXCLUDED_CATEGORY_HANDLES: "  " })).toEqual([
      "halak",
      "korallok",
      "gerinctelenek",
    ])
    expect(excludedCategoryHandlesFrom({ MERCHANT_FEED_EXCLUDED_CATEGORY_HANDLES: " halak , korallok" })).toEqual([
      "halak",
      "korallok",
    ])
    expect(excludedCategoryHandlesFrom({ MERCHANT_FEED_EXCLUDED_CATEGORY_HANDLES: "None" })).toEqual([])
  })
})

describe("the product name in the feed", () => {
  /*
    A catalogue name can carry a double space ("Tubastrea  faulkneri", "Coral Wow!  250ml"). The storefront's title tag, og:title and structured data say one space
    (egySzokoz, commerce #969); Google Merchant and Meta read the raw title, so they said two. WHAT TURNS RED: a double space in the feed title, in the Meta title, in the
    description fallback (the name used when there is no description), or in a variant's title; a name changed beyond its whitespace.
  */
  it("MF-TITLE-SPACE: runs of whitespace are one space in the feed title, the Meta title and the description fallback", () => {
    const item = toMerchantItem(
      product({ title: "  Tubastrea  faulkneri (Orange) - napkorall ", description: "" }),
      variant(),
      context()
    )!
    expect(item.title).toBe("Tubastrea faulkneri (Orange) - napkorall")
    expect(item.description).toBe("Tubastrea faulkneri (Orange) - napkorall")
    expect(toMetaCatalogItem(item).title).toBe("Tubastrea faulkneri (Orange) - napkorall")
  })

  it("MF-TITLE-SPACE: a multi-variant title is the one-spaced name plus the options", () => {
    const first = variant({ id: "variant_1", options: [{ value: "100 ml" } as never] })
    const second = variant({ id: "variant_2", options: [{ value: "250 ml" } as never] })
    const item = toMerchantItem(
      product({ title: "Coral Wow!  250ml", variants: [first, second] }),
      first,
      context()
    )!
    expect(item.title).toBe("Coral Wow! 250ml (100 ml)")
  })

  it("MF-TITLE-SPACE: a name with single spaces is unchanged (accents, signs, case)", () => {
    const item = toMerchantItem(product({ title: "Árvíztűrő TÜKÖRFÚRÓGÉP (Ő) & társa" }), variant(), context())!
    expect(item.title).toBe("Árvíztűrő TÜKÖRFÚRÓGÉP (Ő) & társa")
  })
})
