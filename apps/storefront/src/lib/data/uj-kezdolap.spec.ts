import { beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({
  listCategories: vi.fn(),
  listNonEmptyRootCategories: vi.fn(),
  listProducts: vi.fn(),
  getRegion: vi.fn(),
}))
vi.mock("./categories", () => ({
  listCategories: adat.listCategories,
  listNonEmptyRootCategories: adat.listNonEmptyRootCategories,
}))
vi.mock("./products", () => ({ listProducts: adat.listProducts }))
vi.mock("./regions", () => ({ getRegion: adat.getRegion }))

import { mostErkezett, SZUK_MEZOK } from "./uj-kezdolap"

const kulcs = (nap: string) => JSON.stringify({ v: 1, arrived_on: nap })
const jelolt = (id: string, nap: string | null) => ({
  id,
  created_at: "2026-11-15T00:00:00Z",
  metadata: nap ? { livestock_arrived: kulcs(nap) } : {},
  variants: [{ manage_inventory: false }],
})

beforeEach(() => {
  adat.listCategories.mockReset().mockResolvedValue([
    { id: "c-halak", handle: "halak", parent_category_id: null },
    { id: "c-kor", handle: "korallok", parent_category_id: null },
    { id: "c-gerinc", handle: "gerinctelenek", parent_category_id: null },
    { id: "c-egyeb", handle: "eledelek", parent_category_id: null },
    { id: "c-fiu", handle: "klownhalak", parent_category_id: "c-halak" },
  ])
  adat.listProducts.mockReset()
})

/**
 * A "MOST ERKEZETT" ADATA (A v2, e4352fe7). MI PIROSIT: ha az elo allat kategoriakon (a leszarmazottakkal) kivul mas termek is szerepelne; ha az elso lekeres teljes mezoket kerne (a ~160 elo termek
 * teljes adata a Next gyorsitotar-hataran tul menne); ha nem csak a kivalasztott hat kapna teljes adatot; ha a sorrend a lekeres sorrendje lenne a kivalasztas helyett; ha a lapozas tobb lapot is
 * kerne, mint kell, vagy nem allna meg; ha az elo allat kategoriak hianyaban hibat dobna.
 */
describe("mostErkezett", () => {
  it("no livestock categories: empty, nothing asked", async () => {
    adat.listCategories.mockResolvedValue([{ id: "x", handle: "eledelek" }])
    expect(await mostErkezett("hu", "2026-12-13")).toEqual([])
    expect(adat.listProducts).not.toHaveBeenCalled()
  })

  it("a lean first request over the livestock subtree, then the full data of the chosen six only, in the chosen order", async () => {
    const szuk = [
      jelolt("regi", "2026-09-01"),
      jelolt("a", "2026-12-05"),
      jelolt("b", "2026-12-12"),
    ]
    adat.listProducts.mockImplementation(
      async (arg: { queryParams: Record<string, unknown> }) => {
        if (arg.queryParams.fields === SZUK_MEZOK)
          return { response: { products: szuk, count: 3 } }
        return {
          response: {
            // a teljes lekeres a sajat (fordított) sorrendjében adja vissza
            products: (arg.queryParams.id as string[])
              .slice()
              .reverse()
              .map((id) => ({ id, title: `T ${id}` })),
            count: 2,
          },
        }
      },
    )
    const sor = await mostErkezett("hu", "2026-12-13")
    const [elso, masodik] = adat.listProducts.mock.calls.map(
      (c) => c[0].queryParams,
    )
    expect(elso.fields).toBe(SZUK_MEZOK)
    expect([...(elso.category_id as string[])].sort()).toEqual([
      "c-fiu",
      "c-gerinc",
      "c-halak",
      "c-kor",
    ])
    expect(masodik.id).toEqual(["b", "a"])
    expect(masodik.fields).toBeUndefined()
    expect(sor.map((e) => [e.termek.id, e.erkezett])).toEqual([
      ["b", "2026-12-12"],
      ["a", "2026-12-05"],
    ])
  })

  it("pages the lean request until the count is reached, and no further", async () => {
    const lap = (n: number) =>
      Array.from({ length: 100 }, (_, i) => jelolt(`p${n}-${i}`, null))
    adat.listProducts.mockImplementation(
      async (arg: {
        pageParam?: number
        queryParams: Record<string, unknown>
      }) => {
        if (arg.queryParams.fields === SZUK_MEZOK) {
          const n = arg.pageParam ?? 1
          return {
            response: {
              products: n <= 2 ? lap(n) : lap(3).slice(0, 20),
              count: 220,
            },
          }
        }
        return { response: { products: [], count: 0 } }
      },
    )
    await mostErkezett("hu", "2026-12-13")
    const szukHivasok = adat.listProducts.mock.calls.filter(
      (c) => c[0].queryParams.fields === SZUK_MEZOK,
    )
    expect(szukHivasok.map((c) => c[0].pageParam)).toEqual([1, 2, 3])
  })

  it("the lean request asks for the stock fields the buyable filter needs, and nothing heavier", () => {
    expect(SZUK_MEZOK).toContain("variants.manage_inventory")
    expect(SZUK_MEZOK).toContain("variants.allow_backorder")
    expect(SZUK_MEZOK).toContain("inventory_quantity")
    expect(SZUK_MEZOK).not.toContain("*variants")
  })

  it("reaching the page limit is said in the log, not a silent cut", async () => {
    const figyel = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    const lap = Array.from({ length: 100 }, (_, i) => jelolt(`p${i}`, null))
    const valasz =
      (count: number) =>
      async (arg: { queryParams: Record<string, unknown> }) =>
        arg.queryParams.fields === SZUK_MEZOK
          ? { response: { products: lap, count } }
          : { response: { products: [], count: 0 } }
    adat.listProducts.mockImplementation(valasz(900))
    await mostErkezett("hu", "2026-12-13")
    expect(figyel).toHaveBeenCalledTimes(1)
    expect(figyel.mock.calls[0][0]).toContain("felső határt")
    figyel.mockClear()
    adat.listProducts.mockImplementation(valasz(100))
    await mostErkezett("hu", "2026-12-13")
    expect(figyel).not.toHaveBeenCalled()
    figyel.mockRestore()
  })
})
