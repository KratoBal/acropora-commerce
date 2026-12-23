import { beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({
  listCategories: vi.fn(),
  listNonEmptyRootCategories: vi.fn(),
  listProducts: vi.fn(),
  getRegion: vi.fn(),
  katalogusSzerkezet: vi.fn(),
}))
vi.mock("./categories", () => ({
  listCategories: adat.listCategories,
  listNonEmptyRootCategories: adat.listNonEmptyRootCategories,
}))
vi.mock("./products", () => ({ listProducts: adat.listProducts }))
vi.mock("./regions", () => ({ getRegion: adat.getRegion }))
vi.mock("@lib/szerver/katalogus-szerkezet", () => ({
  katalogusSzerkezet: adat.katalogusSzerkezet,
}))

import { szerkezetEpit } from "@lib/util/katalogus-szerkezet"

import {
  kategoriaOszlop,
  mostErkezett,
  SZUK_MEZOK,
  vasarlasiCel,
  veletlenValogatas,
} from "./uj-kezdolap"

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
  adat.katalogusSzerkezet.mockReset().mockResolvedValue(szerkezetEpit([]))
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

  it("the pages the structure knows of are asked for together; one it did not know of still comes", async () => {
    adat.katalogusSzerkezet.mockResolvedValue(
      szerkezetEpit(
        Array.from({ length: 150 }, (_, i) => ({
          id: `p${i}`,
          categories: [{ id: "c-fiu" }],
        })),
      ),
    )
    const kint: number[] = []
    const egyutt: number[][] = []
    adat.listProducts.mockImplementation(
      async (arg: {
        pageParam?: number
        queryParams: Record<string, unknown>
      }) => {
        if (arg.queryParams.fields !== SZUK_MEZOK)
          return { response: { products: [], count: 0 } }
        const n = arg.pageParam ?? 1
        kint.push(n)
        await new Promise((resolve) => setTimeout(resolve, 5))
        if (kint.length) egyutt.push(kint.splice(0))
        return {
          response: {
            products: Array.from({ length: n <= 2 ? 100 : 20 }, (_, i) =>
              jelolt(`p${n}-${i}`, null),
            ),
            count: 220,
          },
        }
      },
    )
    await mostErkezett("hu", "2026-12-13")
    expect(egyutt).toEqual([[1, 2], [3]])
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

const kat = (
  id: string,
  name: string,
  handle: string,
  parent: string | null = null,
) => ({
  id,
  name,
  handle,
  parent_category_id: parent,
})

/**
 * A VASARLASI CEL SOR ADATA (A v2, acrobot 71662). MI PIROSIT: ha a csempe kategoria-keresese a TELJES reszfara (a leszarmazottakra) nem terne ki; ha a kep nem a kategoria termekebol (az elso kepes termekbol)
 * jonne; ha kep nelkuli kategoria csempet kapna; ha a hianyzo kategoria csempe maradna; ha a lekeres nem a szuk mezoket (id, thumbnail) kerne.
 */
describe("vasarlasiCel", () => {
  beforeEach(() => {
    adat.listCategories.mockResolvedValue([
      kat("c-halak", "Halak", "halak"),
      kat("c-bohoc", "Bohóchalak", "bohochalak", "c-halak"),
      kat("c-sps", "SPS", "sps"),
      kat("c-nano", "Nano akváriumok", "nano-akvariumok"),
    ])
  })

  it("a tile per category found by name, with the photo of the first product that has one, searched in the whole subtree", async () => {
    // the fish photo stands on a product of the SUBcategory, after one without a photo
    adat.katalogusSzerkezet.mockResolvedValue(
      szerkezetEpit([
        { id: "a", thumbnail: null, categories: [{ id: "c-bohoc" }] },
        {
          id: "b",
          thumbnail: "https://x.test/hal.jpg",
          categories: [{ id: "c-bohoc" }],
        },
        {
          id: "c",
          thumbnail: "https://x.test/sps.jpg",
          categories: [{ id: "c-sps" }],
        },
      ]),
    )
    const csempek = await vasarlasiCel()
    expect(csempek.map((c) => [c.kulcs, c.handle, c.kep])).toEqual([
      ["sps", "sps", "https://x.test/sps.jpg"],
      ["halak", "halak", "https://x.test/hal.jpg"],
    ])
    expect(adat.listProducts).not.toHaveBeenCalled()
  })

  it("no categories, or categories without a photographed product: no tile", async () => {
    adat.katalogusSzerkezet.mockResolvedValue(
      szerkezetEpit([
        { id: "a", thumbnail: null, categories: [{ id: "c-sps" }] },
      ]),
    )
    expect(await vasarlasiCel()).toEqual([])
    adat.listCategories.mockResolvedValue([])
    expect(await vasarlasiCel()).toEqual([])
  })
})

/**
 * A "NEKED VALOGATTUK" KESZLET (Balazs 2026-12-13 19:00 UTC). MI PIROSIT: ha nem eladhato (nincs keszleten), kep nelkuli vagy handle nelkuli termek bekerulne; ha a keszlet nem legfeljebb tizennyolc;
 * ha a sorrend nem a veletlen (mindig a lekeres sorrendje); ha a kartya mezoi (id, handle, cim, kep, ar) elmaradnak.
 */
describe("veletlenValogatas", () => {
  const termek = (i: number, over: Record<string, unknown> = {}) => ({
    id: `p${i}`,
    handle: `termek-${i}`,
    title: `Termék ${i}`,
    thumbnail: `https://x.test/${i}.jpg`,
    variants: [
      {
        id: `v${i}`,
        manage_inventory: false,
        calculated_price: {
          calculated_amount: 1000 + i,
          original_amount: 1000 + i,
          currency_code: "huf",
          calculated_price: { price_list_type: "default" },
        },
      },
    ],
    ...over,
  })

  it("only buyable, photographed products with a handle, at most eighteen, as card data", async () => {
    adat.listProducts.mockResolvedValue({
      response: {
        products: [
          ...Array.from({ length: 30 }, (_, i) => termek(i)),
          termek(100, { thumbnail: null }),
          termek(101, { handle: null }),
          termek(102, {
            variants: [
              {
                id: "v",
                manage_inventory: true,
                allow_backorder: false,
                inventory_quantity: 0,
              },
            ],
          }),
        ],
      },
    })
    const lista = await veletlenValogatas("hu")
    expect(lista).toHaveLength(18)
    for (const k of lista) {
      expect(Number(k.id.slice(1))).toBeLessThan(30)
      expect(Object.keys(k).sort()).toEqual([
        "ar",
        "eloAllat",
        "handle",
        "id",
        "thumbnail",
        "title",
      ])
    }
    expect(new Set(lista.map((k) => k.id)).size).toBe(18)
  })

  /**
   * THE LIVESTOCK MARK (Picasso 72215): a livestock photo fills its card, a packshot shows whole. WHAT TURNS IT RED: a product in a
   * DESCENDANT of a livestock category (a clownfish under the fish) without the mark; a packshot with it; the mark read from the listing,
   * whose narrow `categories.id` form the Store API answers with nothing; the row lost when the structure is not there.
   */
  it("a product in the livestock subtree is flagged, a packaged one is not", async () => {
    adat.katalogusSzerkezet.mockResolvedValue(
      szerkezetEpit([
        { id: "p1", categories: [{ id: "c-fiu" }] },
        { id: "p2", categories: [{ id: "c-egyeb" }] },
      ]),
    )
    adat.listProducts.mockResolvedValue({
      response: { products: [termek(1), termek(2), termek(3)] },
    })
    const jelzok = async () =>
      Object.fromEntries(
        (await veletlenValogatas("hu")).map((k) => [k.id, k.eloAllat]),
      )
    expect(await jelzok()).toEqual({ p1: true, p2: false, p3: false })

    adat.katalogusSzerkezet.mockRejectedValue(new Error("502"))
    expect(await jelzok()).toEqual({ p1: false, p2: false, p3: false })
  })

  it("the order is random, not the list's own", async () => {
    adat.listProducts.mockResolvedValue({
      response: { products: Array.from({ length: 30 }, (_, i) => termek(i)) },
    })
    const rendek = new Set<string>()
    for (let i = 0; i < 8; i++)
      rendek.add((await veletlenValogatas("hu")).map((k) => k.id).join())
    expect(rendek.size).toBeGreaterThan(1)
  })
})

/**
 * A KATEGORIA-OSZLOP ADATA (card adf9ee85, `homepage_side`). MI PIROSIT: ha egy jelolt kategoria (barmely szintrol) nem kerulne sorba, vagy egy
 * nem jelolt igen; ha a jelolt sor darabszama nem a teljes reszfara kerdezne; ha jeloles nelkul (a vetites elott) nem a regi szabaly futna.
 */
describe("kategoriaOszlop", () => {
  beforeEach(() => {
    adat.getRegion.mockReset().mockResolvedValue({ id: "reg" })
    adat.listNonEmptyRootCategories.mockReset().mockResolvedValue({
      gyokerek: [{ id: "c-halak", name: "Halak", handle: "halak", rank: 0 }],
      szamok: new Map([["c-halak", 12]]),
      nevek: new Map(),
    })
    // ten products in each category
    adat.katalogusSzerkezet.mockReset().mockResolvedValue(
      szerkezetEpit(
        ["c-halak", "c-fiu", "c-unoka", "c-kor"].flatMap((id) =>
          Array.from({ length: 10 }, (_, i) => ({
            id: `${id}-${i}`,
            categories: [{ id }],
          })),
        ),
      ),
    )
  })

  it("no category marked: the old rule (the non-empty roots), nothing else counted", async () => {
    adat.listCategories.mockResolvedValue([
      {
        id: "c-halak",
        name: "Halak",
        handle: "halak",
        parent_category_id: null,
        metadata: null,
      },
      {
        id: "c-fiu",
        name: "Bohóchalak",
        handle: "bohoc",
        parent_category_id: "c-halak",
        metadata: { homepage_side: false },
      },
    ])
    expect(await kategoriaOszlop("hu")).toEqual([
      { id: "c-halak", nev: "Halak", handle: "halak", darab: 12 },
    ])
    expect(adat.listNonEmptyRootCategories).toHaveBeenCalled()
    expect(adat.listProducts).not.toHaveBeenCalled()
  })

  it("marked categories from any level, in tree order, each counted over its whole subtree; the unmarked root is not a row", async () => {
    adat.listCategories.mockResolvedValue([
      {
        id: "c-halak",
        name: "Halak",
        handle: "halak",
        rank: 1,
        parent_category_id: null,
        metadata: { homepage_side: false },
      },
      {
        id: "c-fiu",
        name: "Bohóchalak",
        handle: "bohoc",
        rank: 0,
        parent_category_id: "c-halak",
        metadata: { homepage_side: true },
      },
      {
        id: "c-unoka",
        name: "Kicsik",
        handle: "kicsik",
        rank: 0,
        parent_category_id: "c-fiu",
        metadata: null,
      },
      {
        id: "c-kor",
        name: "Korallok",
        handle: "korallok",
        rank: 0,
        parent_category_id: null,
        metadata: { homepage_side: true },
      },
    ])
    expect(await kategoriaOszlop("hu")).toEqual([
      { id: "c-kor", nev: "Korallok", handle: "korallok", darab: 10 },
      { id: "c-fiu", nev: "Bohóchalak", handle: "bohoc", darab: 20 },
    ])
    expect(adat.listNonEmptyRootCategories).not.toHaveBeenCalled()
    expect(adat.listProducts).not.toHaveBeenCalled()
  })
})
