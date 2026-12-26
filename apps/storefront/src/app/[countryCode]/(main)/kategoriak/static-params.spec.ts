import { describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({
  listRegions: vi.fn(),
  getRegion: vi.fn(async () => ({ id: "reg_hu" })),
  listCategories: vi.fn(async () => []),
  listNonEmptyRootCategories: vi.fn(async () => ({
    gyokerek: [],
    szamok: new Map(),
    nevek: new Map(),
  })),
}))
vi.mock("server-only", () => ({}))
vi.mock("@lib/data/regions", () => ({
  getRegion: adat.getRegion,
  listRegions: adat.listRegions,
}))
vi.mock("@lib/data/categories", () => ({
  listCategories: adat.listCategories,
  listNonEmptyRootCategories: adat.listNonEmptyRootCategories,
}))
vi.mock("@modules/categories/osszes-kategoria/csoportok", () => ({
  osszesKategoriaCsoportok: vi.fn(async () => []),
}))

import { generateStaticParams } from "./page"

/** WHAT TURNS IT RED: the image built without either language's copy, or a silent backend failing the image build (card a0f0f728). */
describe("kategoriak generateStaticParams", () => {
  const regions = [{ countries: [{ iso_2: "hu" }] }]

  it("builds the page in both languages for each region country", async () => {
    adat.listRegions.mockResolvedValue(regions)
    expect(await generateStaticParams()).toEqual([
      { countryCode: "hu" },
      { countryCode: "en-hu" },
    ])
  })

  it.each([
    ["the regions", adat.listRegions],
    ["the categories", adat.listCategories],
  ])("leaves the page out when %s cannot be read", async (_name, read) => {
    adat.listRegions.mockResolvedValue(regions)
    vi.spyOn(console, "warn").mockImplementation(() => {})
    read.mockRejectedValueOnce(new Error("fetch failed"))
    expect(await generateStaticParams()).toEqual([])
  })
})
