import { beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({
  listProducts: vi.fn(),
  katalogusSzerkezet: vi.fn(),
}))
vi.mock("@lib/config", () => ({
  sdk: { client: { fetch: vi.fn(async () => ({ handles: [] })) } },
}))
vi.mock("@lib/data/cookies", () => ({
  getPublicCacheOptions: async () => ({}),
}))
vi.mock("@lib/data/brands", () => ({ markaLista: vi.fn() }))
vi.mock("@lib/data/tartalom", () => ({ tartalomLista: vi.fn() }))
vi.mock("@lib/data/valogatas", () => ({ valogatasLista: vi.fn() }))
vi.mock("@lib/data/regions", () => ({
  listRegions: async () => [{ countries: [{ iso_2: "hu" }] }],
}))
vi.mock("@lib/data/products", () => ({ listProducts: adat.listProducts }))
vi.mock("@lib/data/categories", () => ({
  listCategories: async () => [
    { id: "szulo", handle: "korallok", parent_category_id: null },
    { id: "gyerek", handle: "sps", parent_category_id: "szulo" },
    { id: "ures", handle: "kessil", parent_category_id: null },
  ],
}))
vi.mock("@lib/szerver/katalogus-szerkezet", () => ({
  katalogusSzerkezet: adat.katalogusSzerkezet,
}))

import { szerkezetEpit } from "@lib/util/katalogus-szerkezet"
import { sitemapReszek } from "@lib/util/sitemap-bejegyzesek"

import { sitemapBemenet } from "./sitemap-adat"

const cimek = async () =>
  sitemapReszek(
    await sitemapBemenet("https://x.test", "kategoriak"),
  ).kategoriak.map(({ url }) => url)

beforeEach(() => {
  adat.listProducts.mockReset()
  adat.katalogusSzerkezet
    .mockReset()
    .mockResolvedValue(
      szerkezetEpit([{ id: "p", categories: [{ id: "gyerek" }] }]),
    )
})

/**
 * THE CATEGORY SITEMAP'S DATA. WHAT TURNS IT RED: a category with no product anywhere below it staying in (every one did until
 * 2026-12-23: the products were asked for `categories.id`, which the Store API answers with nothing); a parent dropped although its child
 * has products; the whole catalogue listed just for this; a missing structure emptying the list.
 */
describe("sitemapBemenet, kategoriak", () => {
  it("the empty category is left out, the parent of a filled one stays, and no product is listed", async () => {
    expect(await cimek()).toEqual([
      "https://x.test/hu/categories/korallok",
      "https://x.test/hu/categories/sps",
    ])
    expect(adat.listProducts).not.toHaveBeenCalled()
  })

  it("without the structure every category stays, and the log says so", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    adat.katalogusSzerkezet.mockRejectedValue(new Error("502"))
    expect(await cimek()).toHaveLength(3)
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })
})
