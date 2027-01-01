import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// the language of the page is its path segment: `hu` (Hungarian) or `en-hu` (English)
const nav = vi.hoisted(() => ({ countryCode: "hu" }))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: nav.countryCode }),
  usePathname: () => "/hu/store",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("q=led"),
}))

const adat = vi.hoisted(() => ({
  listProducts: vi.fn(),
  listProductsWithSort: vi.fn(),
}))
vi.mock("@lib/data/products", () => adat)
const kereses = vi.hoisted(() => ({ keresesTalalatok: vi.fn() }))
vi.mock("@lib/data/termek-kereses", () => kereses)
const szerkezet = vi.hoisted(() => ({ katalogusSzerkezet: vi.fn() }))
vi.mock("@lib/szerver/katalogus-szerkezet", () => szerkezet)
// A nulla-talalat lap (4b) sajat adatot ker; a sajat spec meri, itt ures.
vi.mock("@lib/data/regions", () => ({ getRegion: vi.fn(async () => null) }))
const katAdat = vi.hoisted(() => ({ listCategories: vi.fn() }))
vi.mock("@lib/data/categories", () => ({
  // Alapertek, nem `undefined`: egy ures valasz a teszt-dupla hibaja lenne.
  listNonEmptyRootCategories: vi.fn(async () => ({
    gyokerek: [],
    nevek: new Map(),
    szamok: new Map(),
  })),
  listCategoryIdsWithDescendants: vi.fn(async () => []),
  // the catalogue the card choice resolves a leaf's root from
  listCategories: katAdat.listCategories,
}))
// A kartya gombja a kosar szerver-muveletet importalja; itt nem hivodik.
vi.mock("@lib/data/cart", () => ({ addToCart: vi.fn() }))

import { szerkezetEpit } from "@lib/util/katalogus-szerkezet"

import KeresesLap, { TALALAT_LAP } from "./kereses-lap"

const gyoker = (id: string, name: string) => ({
  id,
  name,
  parent_category_id: null,
})

/**
 * 150 talalat: p0-p89 Technika (ATI es D-D felvaltva), p90-p149 Korallok
 * (marka nelkul). A meta-lekeres 100-asaval jon, tehat ket hivas.
 */
const IDS = Array.from({ length: 150 }, (_, i) => `p${i}`)
const meta = (id: string) => {
  const i = Number(id.slice(1))
  return i < 90
    ? {
        id,
        collection:
          i % 2 === 0
            ? { id: "ati", title: "ATI" }
            : { id: "dd", title: "D-D" },
        // the child category too: only the root becomes a tab
        categories: [
          { id: "lampa", name: "Lámpa", parent_category_id: "tech" },
          gyoker("tech", "Technika"),
        ],
      }
    : { id, collection: null, categories: [gyoker("korall", "Korallok")] }
}

const termekek = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    handle: `p${i}`,
    title: `Termék ${i}`,
    variants: [],
  }))

const lap = async (props: Record<string, unknown> = {}) =>
  render(
    await KeresesLap({ kereses: "led", countryCode: "hu", page: 1, ...props }),
  )

beforeEach(() => {
  katAdat.listCategories.mockResolvedValue([])
  // by default nothing is known in memory: the shop is asked for every result
  szerkezet.katalogusSzerkezet.mockRejectedValue(new Error("502"))
  kereses.keresesTalalatok.mockResolvedValue({
    ids: IDS,
    count: 150,
    csonkolt: false,
  })
  adat.listProducts.mockImplementation(async ({ queryParams }) => ({
    response: {
      products: (queryParams.id as string[]).map(meta),
      count: (queryParams.id as string[]).length,
    },
    nextPage: null,
  }))
  adat.listProductsWithSort.mockResolvedValue({
    response: { products: termekek(TALALAT_LAP), count: 150 },
    nextPage: 2,
  })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  nav.countryCode = "hu"
})

/*
  PARTIAL MATCHES (d1170ac0). RED IF: they are not apart from the full ones, or not named; a page with only partial ones says
  "nothing found"; the count mixes the two; a price order mixes them in, or leaves the buyer without the sorter to go back.
*/
describe("részleges találatok", () => {
  const reszleges = (full: number, partial: number) => {
    const ids = IDS.slice(0, full)
    const resz = IDS.slice(full, full + partial)
    kereses.keresesTalalatok.mockResolvedValue({
      ids,
      count: full,
      csonkolt: false,
      reszleges: resz,
    })
    adat.listProductsWithSort.mockImplementation(async ({ queryParams }) => {
      const kert = queryParams.id as string[]
      return {
        response: {
          products: termekek(150).filter((p) => kert.includes(p.id)),
          count: kert.length,
        },
        nextPage: null,
      }
    })
  }
  const kartyak = (testid: string) =>
    within(screen.getByTestId(testid)).getAllByRole("listitem")

  it("a teljesek után külön cím alatt állnak, a számlálás külön mondja", async () => {
    reszleges(2, 3)
    await lap()
    expect(kartyak("products-list")).toHaveLength(2)
    expect(kartyak("kereses-reszleges")).toHaveLength(3)
    expect(screen.getByTestId("kereses-reszleges-blokk").textContent).toContain(
      "Részleges találatok",
    )
    expect(screen.getByTestId("kereses-talalatszam").textContent).toBe(
      "2 találat erre: „led”, és 3 részleges találat.",
    )
    // one list for the shop, the full ones first
    expect(adat.listProductsWithSort.mock.calls[0][0].queryParams.id).toEqual(
      IDS.slice(0, 5),
    )
  })

  it("csak részleges találatnál nem a nincs-találat lap áll", async () => {
    reszleges(0, 2)
    await lap()
    expect(screen.queryByTestId("products-list")).toBeNull()
    expect(kartyak("kereses-reszleges")).toHaveLength(2)
    expect(screen.getByTestId("kereses-talalatszam").textContent).toBe(
      "Nincs teljes találat erre: „led”. 2 részleges találat.",
    )
  })

  it("ár szerint csak a teljesek látszanak, kimondva, a rendező marad", async () => {
    reszleges(1, 3)
    await lap({ sortBy: "price_asc" })
    expect(adat.listProductsWithSort.mock.calls[0][0].queryParams.id).toEqual([
      "p0",
    ])
    expect(screen.queryByTestId("kereses-reszleges")).toBeNull()
    expect(screen.getByTestId("kereses-reszleges-ar").textContent).toContain(
      "A részleges találatok (3)",
    )
    expect(screen.getAllByRole("combobox").length).toBeGreaterThan(0)
  })

  it("ár szerint, teljes találat nélkül, a részlegesek rendeződnek", async () => {
    reszleges(0, 3)
    await lap({ sortBy: "price_asc" })
    expect(adat.listProductsWithSort.mock.calls[0][0].queryParams.id).toEqual(
      IDS.slice(0, 3),
    )
    expect(screen.queryByTestId("kereses-reszleges-ar")).toBeNull()
    expect(kartyak("kereses-reszleges")).toHaveLength(3)
  })
})

/**
 * A KERESESI TALALATOK LAPJA (152:88). MI PIROSIT: ha a fej nem a keresest
 * mutatja; ha a csonkolas sora hianyzik vagy kitalalt szammal all; ha a fulek
 * nem a talalatok gyokereit szamoljak; ha a Márka nem a talalatokbol jon; ha
 * a szuro nem jut el a lekerdezesig; ha ures halmazzal lekerdezes indul.
 */
describe("a keresési találatok lapja", () => {
  /**
   * A TALALATI SORREND (K19, 2026-12-16): rendezes nelkul a vegpont rangsorolva adja a talalatokat, a vevo valasztotta rendezesnel a mai sorrendet kerjuk.
   * MI PIROSIT: ha a rangsor kerese elmarad az alapertelmezett lapon, vagy egy valasztott rendezesnel is kerjuk (a "Legujabbak" nem a legujabbat adna).
   */
  it("rendezés nélkül rangsort kér, választott rendezésnél a mai sorrendet", async () => {
    await lap()
    expect(kereses.keresesTalalatok).toHaveBeenLastCalledWith("led", {
      relevancia: true,
    })
    cleanup()
    await lap({ sortBy: "created_at" })
    expect(kereses.keresesTalalatok).toHaveBeenLastCalledWith("led", {
      relevancia: false,
    })
    cleanup()
    await lap({ sortBy: "price_asc" })
    expect(kereses.keresesTalalatok).toHaveBeenLastCalledWith("led", {
      relevancia: false,
    })
  })

  it("a fej: felülcím, cím, a mező a kérdéssel, a találatszám", async () => {
    await lap()
    expect(screen.getByTestId("store-page-title").textContent).toBe("Találatok")
    const mezo = screen.getByRole("searchbox", { name: "Keresés" })
    expect((mezo as HTMLInputElement).defaultValue).toBe("led")
    expect(mezo.closest("form")?.getAttribute("action")).toBe("/hu/store")
    expect(screen.getByTestId("kereses-talalatszam").textContent).toBe(
      "150 találat erre: „led”",
    )
  })

  it("a csonkolás sora csak levágott listánál áll, a szám a válaszból", async () => {
    await lap()
    expect(screen.queryByTestId("kereses-csonkolt")).toBeNull()
    cleanup()

    kereses.keresesTalalatok.mockResolvedValue({
      ids: IDS,
      count: 137,
      csonkolt: true,
    })
    await lap()
    expect(screen.getByTestId("kereses-csonkolt").textContent).toContain(
      "Több mint 137 termék illik erre a keresésre, itt a 137 legújabb látszik.",
    )
    // időrendi (alap) rendezésnél nincs ár-mondat
    expect(screen.queryByTestId("kereses-csonkolt-ar")).toBeNull()
  })

  // kártya 30b376de: a levágott listán az ár szerinti sorrend csak a legújabbakra érvényes, és ezt a lap kimondja.
  // MI PIROSÍT: az ár-mondat hiányzik ár szerinti rendezésnél, vagy megjelenik időrendinél vagy levágatlan listánál.
  it("levágott listán az ár szerinti rendezés kimondja, hogy csak a legújabbakon fut", async () => {
    kereses.keresesTalalatok.mockResolvedValue({
      ids: IDS,
      count: 137,
      csonkolt: true,
    })
    for (const sortBy of ["price_asc", "price_desc"]) {
      await lap({ sortBy })
      expect(screen.getByTestId("kereses-csonkolt-ar").textContent).toBe(
        "Az ár szerinti sorrend is csak erre a 137 legújabb találatra érvényes: egy régebbi, olcsóbb termék kimaradhat belőle.",
      )
      cleanup()
    }
    kereses.keresesTalalatok.mockResolvedValue({
      ids: IDS,
      count: 150,
      csonkolt: false,
    })
    await lap({ sortBy: "price_asc" })
    expect(screen.queryByTestId("kereses-csonkolt-ar")).toBeNull()
  })

  it("a besorolás 100-asával kéri le a találatokat, a gyökérrel és a márkával", async () => {
    await lap()
    const hivasok = adat.listProducts.mock.calls.map(([h]) => h.queryParams)
    expect(hivasok.map((q) => q.id.length)).toEqual([100, 50])
    expect(hivasok[0].fields).toBe(
      "id,collection.id,collection.title,*categories",
    )
  })

  /**
   * WHAT TURNS IT RED: the search asking the shop for what the memory holds (it was most of the page's work, at every search); the tabs or
   * the brands counting otherwise from the memory than from the shop; a product published since the last read left out of them.
   */
  it("from memory: only the results it does not know are asked for, and the tabs and brands are the same", async () => {
    const szamok = () => [
      screen.getByTestId("kereses-gyokerek").textContent,
      screen.getByTestId("kereses-markak").textContent,
    ]
    await lap()
    const boltbol = szamok()
    cleanup()
    adat.listProducts.mockClear()
    szerkezet.katalogusSzerkezet.mockResolvedValue(
      szerkezetEpit(IDS.slice(0, 148).map(meta)),
    )
    await lap()
    expect(adat.listProducts.mock.calls.map(([h]) => h.queryParams.id)).toEqual(
      [["p148", "p149"]],
    )
    expect(szamok()).toEqual(boltbol)
    cleanup()
    adat.listProducts.mockClear()
    szerkezet.katalogusSzerkezet.mockResolvedValue(szerkezetEpit(IDS.map(meta)))
    await lap()
    expect(adat.listProducts).not.toHaveBeenCalled()
    expect(szamok()).toEqual(boltbol)
  })

  // kártya 30b376de: a 200-as vágás megszűnt, a lista a TELJES találathalmazon fut (a 201. találatot is látja).
  // MI PIROSÍT: a lap levág a rendezés előtt, vagy nem jelöli időrendinek az azonosítókat (akkor minden lap minden csomagot lehívna).
  it("a lista a teljes találathalmazon fut: 250 azonosító egyben megy a rendezéshez, időrendiként jelölve", async () => {
    const sok = Array.from({ length: 250 }, (_, i) => `p${i}`)
    kereses.keresesTalalatok.mockResolvedValue({
      ids: sok,
      count: 250,
      csonkolt: false,
    })
    await lap()
    const hivas = adat.listProductsWithSort.mock.calls[0][0]
    expect(hivas.queryParams.id).toEqual(sok)
    expect(hivas.queryParams.id).toContain("p200")
    expect(hivas.azonositokIdorendben).toBe(true)
    // a besorolás is mind a 250-re: 100 + 100 + 50
    expect(
      adat.listProducts.mock.calls.map(([h]) => h.queryParams.id.length),
    ).toEqual([100, 100, 50])
  })

  it("a fülek a találatok gyökerei, darabszámmal; az Összes az aktív", async () => {
    await lap()
    const fulek = within(screen.getByTestId("kereses-gyokerek")).getAllByRole(
      "link",
    )
    expect(fulek.map((a) => a.textContent)).toEqual([
      "Összes",
      "Technika · 90",
      "Korallok · 60",
    ])
    expect(fulek[0].getAttribute("aria-current")).toBe("page")
    expect(fulek[1].getAttribute("href")).toBe("?q=led&gyoker=tech")
  })

  it("a Márka a találatokból számol, és a gyökérre szűkül", async () => {
    await lap()
    const markak = within(screen.getByTestId("kereses-markak"))
      .getAllByRole("link")
      .map((a) => a.textContent)
    expect(markak).toEqual(["ATI45", "D-D45"])
    cleanup()

    await lap({ gyoker: "korall" })
    expect(screen.queryByTestId("kereses-markak")).toBeNull()
    expect(
      within(screen.getByTestId("kereses-szurok")).getByText(
        "Ezekhez a találatokhoz nincs márkaadat.",
      ),
    ).toBeTruthy()
  })

  /*
   * MOBILON (254:73) a szuro egy "Szűrők N" gomb mogott all; N a bekapcsolt
   * szurok szama (gyoker es markak). A panel ugyanazokat a marka-linkeket adja.
   */
  it("mobilon a Szűrők gomb a bekapcsolt szűrőket számolja, a panel ugyanazt adja", async () => {
    await lap({ gyoker: "tech", markak: ["dd"] })
    const mobil = screen.getByTestId("kereses-szurok-mobil")
    expect(mobil.querySelector("summary")?.textContent).toBe("Szűrők 2")
    const linkek = within(mobil)
      .getAllByRole("link")
      .map((a) => a.getAttribute("href"))
    expect(linkek).toContain("?q=led&gyoker=tech")
    expect(linkek).toContain("?q=led&gyoker=tech&marka=dd&marka=ati")
    cleanup()

    await lap()
    expect(
      screen.getByTestId("kereses-szurok-mobil").querySelector("summary")
        ?.textContent,
    ).toBe("Szűrők")
  })

  it("a szűrő a lekérdezésig jut: a gyökér és a márka metszete, 18-asával", async () => {
    await lap({ gyoker: "tech", markak: ["dd"], sortBy: "price_asc", page: 2 })
    const [hivas] = adat.listProductsWithSort.mock.calls[0]
    expect(hivas.page).toBe(2)
    expect(hivas.sortBy).toBe("price_asc")
    expect(hivas.queryParams.limit).toBe(TALALAT_LAP)
    expect(hivas.queryParams.id).toHaveLength(45)
    expect(hivas.queryParams.id.slice(0, 2)).toEqual(["p1", "p3"])
    expect(String(hivas.queryParams.fields)).toContain("*collection")
  })

  it("nulla találatnál a nincs-találat lap áll, lekérdezés nélkül", async () => {
    kereses.keresesTalalatok.mockResolvedValue({
      ids: [],
      count: 0,
      csonkolt: false,
    })
    await lap()
    expect(adat.listProductsWithSort).not.toHaveBeenCalled()
    expect(adat.listProducts).not.toHaveBeenCalled()
    expect(screen.getByTestId("store-page-title").textContent).toBe(
      "Nincs találat",
    )
    expect(
      (screen.getByRole("searchbox", { name: "Keresés" }) as HTMLInputElement)
        .defaultValue,
    ).toBe("led")
    expect(screen.getByTestId("kereses-nincs-talalat")).toBeTruthy()
  })

  it("üres szűrt halmaznál sincs lekérdezés, és a szűrőt nevezi meg", async () => {
    await lap({ gyoker: "korall", markak: ["ati"] })
    expect(adat.listProductsWithSort).not.toHaveBeenCalled()
    expect(screen.getByTestId("kereses-szurt-ures").textContent).toBe(
      "A szűrőkkel együtt nincs találat.",
    )
    expect(screen.queryByTestId("kereses-nincs-talalat")).toBeNull()
  })

  it("a hol tartunk sor és a További találatok a következő lapra visz", async () => {
    await lap()
    expect(screen.getByTestId("kereses-hol-tartunk").textContent).toBe(
      "18 / 150 találat",
    )
    expect(screen.getByTestId("kereses-tovabb").getAttribute("href")).toBe(
      "?q=led&page=2",
    )
    expect(screen.getAllByTestId("commerce-termek-kartya")).toHaveLength(
      TALALAT_LAP,
    )
    // Mobilon ket oszlop tomor kartyaval (254:84).
    expect(
      screen.getAllByTestId("commerce-termek-kartya")[0].querySelector("h2")
        ?.className,
    ).toContain("text-[13px]")
  })

  describe("a kártya termékenként", () => {
    const kartyak = () =>
      within(screen.getByTestId("products-list")).getAllByRole("listitem")
    const elo = (li: HTMLElement) =>
      li.querySelector("[data-testid='category-product-card-livestock']")
    const muszaki = (li: HTMLElement) =>
      li.querySelector("[data-testid='commerce-termek-kartya']")

    it("az élő állat az élő állat kártyáját kapja, a műszaki a műszakit", async () => {
      adat.listProductsWithSort.mockResolvedValue({
        response: {
          products: [
            {
              ...termekek(1)[0],
              id: "pe",
              categories: [{ id: "k", name: "Korallok", mpath: "k" }],
            },
            {
              ...termekek(1)[0],
              id: "pt",
              categories: [{ id: "t", name: "Technika", mpath: "t" }],
            },
          ],
          count: 2,
        },
        nextPage: null,
      })
      await lap()
      const lista = kartyak()
      expect(elo(lista[0])).not.toBeNull()
      expect(muszaki(lista[0])).toBeNull()
      expect(muszaki(lista[1])).not.toBeNull()
      expect(elo(lista[1])).toBeNull()
      // a lista mezői között ott a kategória, amiből a választás dolgozik
      expect(
        adat.listProductsWithSort.mock.calls[0][0].queryParams.fields,
      ).toContain("*categories")
    })

    it("a gyökér nélküli levél a katalógusból oldódik fel, hibás katalógusnál a műszaki marad", async () => {
      const level = {
        ...termekek(1)[0],
        id: "pl",
        categories: [{ id: "g1", name: "Rákok", mpath: "g.g1" }],
      }
      adat.listProductsWithSort.mockResolvedValue({
        response: { products: [level], count: 1 },
        nextPage: null,
      })
      katAdat.listCategories.mockResolvedValue([
        { id: "g", name: "Gerinctelenek", parent_category_id: null },
        { id: "g1", name: "Rákok", parent_category_id: "g" },
      ])
      await lap()
      expect(elo(kartyak()[0])).not.toBeNull()
      cleanup()

      katAdat.listCategories.mockRejectedValue(new Error("hálózati hiba"))
      await lap()
      expect(muszaki(kartyak()[0])).not.toBeNull()
    })
  })

  it("az angol szegmensen a fej, a szűrő és a lapozás angolul áll", async () => {
    nav.countryCode = "en-hu"
    await lap({ countryCode: "en-hu" })
    expect(screen.getByTestId("store-page-title").textContent).toBe("Results")
    expect(screen.getByTestId("kereses-talalatszam").textContent).toBe(
      "150 results for “led”",
    )
    expect(screen.getByRole("complementary", { name: "Filter" })).toBeTruthy()
    expect(screen.getByTestId("kereses-hol-tartunk").textContent).toBe(
      "18 / 150 results",
    )
    expect(screen.getByTestId("kereses-tovabb").textContent).toBe(
      "More results",
    )
    expect(screen.getByTestId("kereses-csoport-cim").textContent).toBe(
      "All results",
    )
  })
})

/** A KERESO AZ A V2 NEZETBEN (kartya 976dcdf5). MI PIROSIT: ha a kapcsolo mellett a lap a regi hatterrel es cimmel all, a muszaki termek nem az A kartyat kapja, vagy a lista elveszti a kategoria lap racsat. */
describe("a keresési találatok az A v2 nézetben", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("a kategória lap háttere, címe, rácsa és kártyája", async () => {
    vi.stubEnv("ACROPORA_A2_AKTIV", "true")
    await lap()
    expect(screen.getByTestId("kereses-lap").className).toContain("bg-tk-bg")
    expect(screen.getByTestId("store-page-title").className).toBe(
      "text-h1 text-tk-ink",
    )
    expect(screen.getByTestId("products-list").className).toContain(
      "large:grid-cols-4",
    )
    expect(screen.getAllByTestId("a2-kartya").length).toBeGreaterThan(0)
  })

  it("a kapcsoló nélkül a régi lap", async () => {
    await lap()
    expect(screen.getByTestId("kereses-lap").className).toContain(
      "bg-acr-shell",
    )
    expect(screen.queryByTestId("a2-kartya")).toBeNull()
  })
})
