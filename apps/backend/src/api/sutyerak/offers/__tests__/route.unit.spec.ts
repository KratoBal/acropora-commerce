import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { getVariantAvailability } from "@medusajs/framework/utils"

import { arCsokkentesOf } from "../../../../../../storefront/src/lib/util/get-product-price"
import { keszletJelOf } from "../../../../../../storefront/src/modules/products/components/stock-state/keszlet-jel"
import middlewares from "../../../middlewares"
import { POST } from "../route"
import { PostSutyerakOffers, SKUS_MAX } from "../validators"

jest.mock("@medusajs/framework/utils", () => ({ ...jest.requireActual("@medusajs/framework/utils"), getVariantAvailability: jest.fn() }))

/**
 * THE SHOP'S PRICE AND MARK FOR THE ASSISTANT (card 99a83bee, acrobot 80899). WHAT TURNS THIS RED: a price or a mark that is not what the product's page shows; a product
 * the shop does not show; an answer for a caller without the token.
 */
const TOKEN = "a-bolt-kulcsa"
const saved = { ...process.env }
beforeEach(() => {
  Object.assign(process.env, { ACROPORA_SUTYERAK_AI_URL: "http://ai.test", ACROPORA_SUTYERAK_AI_TOKEN: TOKEN })
})
afterEach(() => {
  process.env = { ...saved }
})

const SHOWN = { status: "published", sales_channels: [{ id: "web" }] }
const variant = (sku: string, extra: object = {}, quantity = 0) => ({
  row: { id: `v-${sku}`, sku, title: sku, manage_inventory: true, allow_backorder: true, calculated_price: { calculated_amount: 19000 }, product: SHOWN, ...extra },
  quantity,
})

const offers = async (variants: ReturnType<typeof variant>[], { authorization = `Bearer ${TOKEN}`, store = {}, currency = "huf", skus = variants.map(({ row }) => row.sku) } = {}) => {
  const asked: { entity: string; filters?: unknown; context?: unknown }[] = []
  const graph = async (input: { entity: string; filters?: { sku?: string[] }; context?: unknown }) => {
    asked.push(input)
    if (input.entity === "store") return { data: [{ default_region_id: "hu", default_sales_channel_id: "web", ...store }] }
    if (input.entity === "region") return { data: [{ currency_code: currency }] }
    return { data: variants.map(({ row }) => row).filter(({ sku }) => input.filters!.sku!.includes(sku)) }
  }
  jest.mocked(getVariantAvailability).mockImplementation((async (_query: unknown, { variant_ids, sales_channel_id }: { variant_ids: string[]; sales_channel_id: string }) => {
    expect(sales_channel_id).toBe("web")
    return Object.fromEntries(variant_ids.map((id) => [id, { availability: variants.find(({ row }) => row.id === id)!.quantity, sales_channel_id }]))
  }) as never)
  const res = { code: 200, body: undefined as unknown, setHeader: jest.fn(), status: (code: number) => ((res.code = code), res), json: (body: unknown) => void (res.body = body) }
  await POST({ headers: { authorization }, validatedBody: { skus }, scope: { resolve: () => ({ graph }) } } as never, res as never)
  return { code: res.code, body: res.body as { offers: object[] }, asked, res }
}

describe("POST /sutyerak/offers", () => {
  it("the page's marks: in stock, orderable at zero, and what cannot be bought", async () => {
    const { body, res } = await offers([
      variant("van", {}, 3),
      variant("nulla"),
      variant("nem-rendelheto", { allow_backorder: false }),
      variant("utolso", { allow_backorder: false }, 1),
      variant("nem-kovetett", { manage_inventory: false, allow_backorder: false }),
    ])
    expect(body.offers).toEqual(
      [["van", "in_stock"], ["nulla", "orderable"], ["nem-rendelheto", "unavailable"], ["utolso", "in_stock"], ["nem-kovetett", "orderable"]].map(([sku, availability]) => ({
        sku,
        variant: sku,
        priceHuf: 19000,
        availability,
        previousPriceHuf: null,
        discountPercent: null,
      }))
    )
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store")
  })

  it("the mark is the product page's own, in every case (the page's rule is read from the storefront's file)", async () => {
    const all = [true, false, null].flatMap((manage_inventory) =>
      [true, false, null].flatMap((allow_backorder) => [-1, 0, 1, 7].flatMap((quantity) => [19000, 0, null].map((calculated_amount) => ({ manage_inventory, allow_backorder, quantity, calculated_amount }))))
    )
    const { body } = await offers(all.map(({ quantity, calculated_amount, ...rest }, index) => variant(`${index}`, { ...rest, calculated_price: { calculated_amount } }, quantity)))
    const marks = body.offers.map((offer) => (offer as { availability: string }).availability)
    const OURS = { raktaron: "in_stock", rendelheto: "orderable", nincs: "unavailable", "nincs-ar": "unavailable" }
    expect(marks).toEqual(
      all.map(({ quantity, calculated_amount, ...rest }) => OURS[keszletJelOf([{ ...rest, inventory_quantity: quantity, calculated_price: { calculated_amount } }])])
    )
    expect(new Set(marks).size).toBe(3)
  })

  it("nothing leaves that the page does not show: no count, no other field", async () => {
    const { body } = await offers([variant("a", { cost_price: 777123, metadata: { titok: 777123 } }, 777123)])
    expect(body.offers).toEqual([{ sku: "a", variant: "a", priceHuf: 19000, availability: "in_stock", previousPriceHuf: null, discountPercent: null }])
    expect(JSON.stringify(body)).not.toContain("777123")
  })

  it("without a price it cannot be bought, whatever the stock is", async () => {
    const { body } = await offers([variant("a", { calculated_price: null }, 5), variant("b", { calculated_price: { calculated_amount: 0 } }, 5)])
    expect(body.offers).toEqual(["a", "b"].map((sku) => ({ sku, variant: sku, priceHuf: null, availability: "unavailable", previousPriceHuf: null, discountPercent: null })))
  })

  it("whole forints as on the page, and a name the AI still takes (it refuses the question over 300 letters)", async () => {
    const { body } = await offers([variant("a", { title: ` ${"n".repeat(400)}`, calculated_price: { calculated_amount: 19000.4 } })])
    expect(body.offers).toEqual([{ sku: "a", variant: "n".repeat(300), priceHuf: 19000, availability: "orderable", previousPriceHuf: null, discountPercent: null }])
  })

  it("the price is asked in the store's own region", async () => {
    const { asked } = await offers([variant("a")])
    expect(JSON.stringify(asked.at(-1)!.context)).toContain('"region_id":"hu"')
    expect(asked.at(-1)!.filters).toEqual({ sku: ["a"] })
  })

  it("a draft, a product of another channel and an unknown number are left out", async () => {
    const { body } = await offers(
      [variant("a"), variant("vazlat", { product: { ...SHOWN, status: "draft" } }), variant("mashol", { product: { ...SHOWN, sales_channels: [{ id: "b2b" }] } }), variant("arva", { product: null })],
      { skus: ["a", "vazlat", "mashol", "arva", "nincs"] }
    )
    expect(body.offers).toMatchObject([{ sku: "a" }])
    expect((await offers([], { skus: ["nincs"] })).body).toEqual({ offers: [] })
  })

  it("a store that does not sell in forints is an error, not a wrong price", async () => {
    await expect(offers([variant("a")], { currency: "eur" })).rejects.toThrow("forints")
    await expect(offers([variant("a")], { store: { default_region_id: null } })).rejects.toThrow("region")
  })

  it("only for the AI service: another token, none, or none set here is a 401, and nothing is read", async () => {
    for (const authorization of ["Bearer mas", "", TOKEN]) {
      const { code, asked } = await offers([variant("a")], { authorization })
      expect([code, asked]).toEqual([401, []])
    }
    process.env.ACROPORA_SUTYERAK_AI_TOKEN = ""
    expect((await offers([variant("a")], { authorization: "Bearer " })).code).toBe(401)
  })

  it("the body is checked before the route", () => {
    const route = middlewares.routes!.find(({ matcher }) => matcher === "/sutyerak/offers")!
    expect([route.methods ?? route.method, route.middlewares!.length]).toEqual([["POST"], 1])
    expect(PostSutyerakOffers.safeParse({ skus: ["a"] }).success).toBe(true)
    for (const skus of [[], [""], [1], Array(SKUS_MAX + 1).fill("a"), undefined]) expect(PostSutyerakOffers.safeParse({ skus }).success).toBe(false)
  })
})

/*
  THE REDUCTION IS THE PAGE'S (card 99a83bee). One table of variants goes to the route and to the storefront's own function, and the two must say the same. WHAT TURNS
  THIS RED: a previous price the page does not write (a sale price list without the 30-day lowest price, Medusa's original price), or a percent rounded up.
*/
describe("the reduced price as the product's page writes it", () => {
  const lowest = (amount: string, extra: object = {}) => ({
    omnibus_lowest_price_30d: JSON.stringify({ amount, currency: "huf", complete: true, history_begins: "2026-10-01", reduction_start: "2026-12-20", ...extra }),
  })
  const priced = (calculated_amount: number, price_list_type: string | null) => ({
    calculated_amount,
    original_amount: 13800,
    currency_code: "huf",
    calculated_price: { price_list_type },
  })
  const TABLE = [
    ["sale-with-the-lowest-price", priced(11900, "sale"), lowest("13800"), { previousPriceHuf: 13800, discountPercent: 13 }],
    ["sale-without-it", priced(11900, "sale"), null, { previousPriceHuf: null, discountPercent: null }],
    ["no-sale-price-list", priced(11900, null), lowest("13800"), { previousPriceHuf: null, discountPercent: null }],
    ["lowest-price-not-above", priced(11900, "sale"), lowest("11900"), { previousPriceHuf: null, discountPercent: null }],
    ["broken-text", priced(11900, "sale"), { omnibus_lowest_price_30d: "{" }, { previousPriceHuf: null, discountPercent: null }],
    ["gap-in-the-history", priced(11900, "sale"), lowest("13800", { complete: false }), { previousPriceHuf: null, discountPercent: null }],
    ["percent-rounded-down", priced(6650, "sale"), lowest("10000"), { previousPriceHuf: 10000, discountPercent: 33 }],
    ["below-one-percent", priced(9990, "sale"), lowest("10000"), { previousPriceHuf: 10000, discountPercent: null }],
  ] as const

  it.each(TABLE)("%s", async (sku, calculated_price, metadata, expected) => {
    const { body } = await offers([variant(sku, { calculated_price, metadata })])
    const page = arCsokkentesOf({ calculated_price, metadata } as never)
    expect(body.offers[0]).toMatchObject(expected)
    expect({ previousPriceHuf: page?.reference_number ?? null, discountPercent: Number(page?.percentage_diff) || null }).toEqual(expected)
  })

  it("the previous price goes in whole forints, as the price does", async () => {
    const { body } = await offers([variant("a", { calculated_price: priced(11900, "sale"), metadata: lowest("13800.4") })])
    expect(body.offers[0]).toMatchObject({ previousPriceHuf: 13800, discountPercent: 13 })
  })

  it("asks the variant's metadata, where the OS writes the lowest price", async () => {
    const { asked } = await offers([variant("van")])
    expect(asked.find(({ entity }) => entity === "variant")).toMatchObject({ fields: expect.arrayContaining(["metadata", "calculated_price.*"]) })
  })

  it("the backend's copy of the storefront's rule is the storefront's", () => {
    const header =
      "// GENERATED, do not edit by hand: a copy of apps/storefront/src/lib/util/omnibus.ts (the two apps cannot import each other).\n// Regenerate: OMNIBUS_IRAS=1 npx jest src/api/sutyerak/offers (in apps/backend); the same spec fails while the two differ.\n"
    const source = readFileSync(join(__dirname, "../../../../../../storefront/src/lib/util/omnibus.ts"), "utf8")
    const copy = join(__dirname, "../../../../workflows/utils/sutyerak/omnibus.generated.ts")
    if (process.env.OMNIBUS_IRAS === "1") writeFileSync(copy, header + source)
    expect(readFileSync(copy, "utf8")).toBe(header + source)
  })
})
