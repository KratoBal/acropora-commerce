import { describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({
  getRegion: vi.fn(async () => ({ id: "reg_1" })),
  listProducts: vi.fn(async () => ({
    response: {
      products: [
        {
          id: "p1",
          handle: "h",
          title: "Termék",
          images: [],
          variants: [{ id: "v1", sku: "K-1", calculated_price: null }],
          metadata: null,
          categories: [],
        },
      ],
    },
  })),
}))
vi.mock("@lib/data/regions", () => ({ getRegion: adat.getRegion }))
vi.mock("@lib/data/products", () => ({ listProducts: adat.listProducts }))
vi.mock("@lib/data/categories", () => ({ listCategories: async () => [] }))
vi.mock("@lib/data/product-knowledge", () => ({
  termekTudas: async () => null,
}))
vi.mock("@lib/data/brands", () => ({ termekMarka: async () => null }))
vi.mock("@lib/data/nem-kaphato", () => ({ nemKaphatoTermek: async () => null }))
vi.mock("@modules/products/templates", () => ({
  default: () => null,
}))
vi.mock("@modules/products/templates/nem-kaphato-lap", () => ({
  default: () => null,
}))

import JsonLd from "@modules/common/components/json-ld"

import { termekLapTorzs } from "./termek-lap-torzs"

const params = { countryCode: "hu", handle: "h" }
type Elem = { type: unknown; props: { children?: Elem[] } }
const jsonLdDb = (fa: unknown) =>
  (((fa as Elem).props.children ?? []) as Elem[]).filter(
    (e) => e && e.type === JsonLd,
  ).length

/**
 * A TERMEKLAP-TORZS JSON-LD KAPCSOLOJA (A v2 elonezet, acrobot 71510). MI PIROSIT: ha a regi utak (alapertelmezes) elvesztenek JSON-LD-t; ha a `strukturaltAdat: false` mellett is kikerulne a
 * strukturalt adat (a nem indexelt elonezet a regi cimet allitana sajatjanak).
 */
describe("termekLapTorzs: strukturalt adat", () => {
  it("by default both blocks (breadcrumb, product) are there, as on the old route", async () => {
    expect(jsonLdDb(await termekLapTorzs(params))).toBe(2)
  })

  it("with strukturaltAdat: false there is none", async () => {
    expect(
      jsonLdDb(
        await termekLapTorzs(params, undefined, { strukturaltAdat: false }),
      ),
    ).toBe(0)
  })
})
