import { beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({
  termekLapTorzs: vi.fn(),
  listProducts: vi.fn(),
  getRegion: vi.fn(),
}))
vi.mock("@modules/products/templates/termek-lap-torzs", () => ({
  termekLapTorzs: adat.termekLapTorzs,
}))
vi.mock("@lib/data/products", () => ({ listProducts: adat.listProducts }))
vi.mock("@lib/data/regions", () => ({ getRegion: adat.getRegion }))
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
}))

import UjTermekOldal, { generateMetadata, generateStaticParams } from "./page"

beforeEach(() => {
  adat.termekLapTorzs.mockReset().mockResolvedValue("torzs")
  adat.listProducts.mockReset().mockResolvedValue({
    response: { products: [{ title: "Aquaforest Reef Salt" }] },
  })
  adat.getRegion.mockReset().mockResolvedValue({ id: "reg_1" })
})

const params = { countryCode: "hu", handle: "aquaforest-reef-salt" }

/**
 * AZ A V2 TERMEKOLDAL-ELONEZET UTVONALA (acrobot 71510). MI PIROSIT: ha az utvonal indexelheto lenne (a regi oldallal azonos tartalom ketszer a keresoben); ha a regi lap-torzs JSON-LD-vel jonne
 * (a strukturalt adat a regi cimet allitana a sajatjanak); ha nem a regi torzset hasznalna (a kaphatosag, a kosar, az egyedi darab szabalya ketszer lenne megirva); ha a build elore legyartana
 * az osszes termeket; ha ismeretlen regio 404 helyett hibat dobna.
 */
describe("az uj termekoldal utvonala", () => {
  it("is not indexed and not followed", async () => {
    const meta = await generateMetadata({ params: Promise.resolve(params) })
    expect(meta.robots).toEqual({ index: false, follow: false })
    expect(meta.title).toBeTruthy()
  })

  it("renders the existing body of the product page, without structured data", async () => {
    expect(await UjTermekOldal({ params: Promise.resolve(params) })).toBe(
      "torzs",
    )
    expect(adat.termekLapTorzs).toHaveBeenCalledWith(params, undefined, {
      strukturaltAdat: false,
      arculat: "a2",
    })
  })

  it("builds nothing ahead of time, and an unknown region is a 404", async () => {
    expect(await generateStaticParams()).toEqual([])
    adat.getRegion.mockResolvedValue(null)
    await expect(
      generateMetadata({ params: Promise.resolve(params) }),
    ).rejects.toThrow("NEXT_NOT_FOUND")
  })
})
