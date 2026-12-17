import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({ listProducts: vi.fn() }))
vi.mock("@lib/data/products", () => adat)
const regio = vi.hoisted(() => ({ getRegion: vi.fn() }))
vi.mock("@lib/data/regions", () => regio)
const katAdat = vi.hoisted(() => ({
  listNonEmptyRootCategories: vi.fn(),
  listCategoryIdsWithDescendants: vi.fn(),
}))
vi.mock("@lib/data/categories", () => katAdat)

import NincsTalalatLap from "./nincs-talalat-lap"

const kat = (
  id: string,
  handle: string,
  category_children: { id: string; handle: string }[] = [],
) => ({ id, handle, category_children })

const GYOKEREK = [
  kat("k", "korallok"),
  kat("h", "halak"),
  kat("t", "termékek", [{ id: "v", handle: "vízkezelés---termékek" }]),
  kat("g", "gerinctelenek"),
]

const lap = async () =>
  render(await NincsTalalatLap({ kereses: "xyzzypump123", countryCode: "hu" }))

beforeEach(() => {
  regio.getRegion.mockResolvedValue({ id: "reg_hu" })
  katAdat.listNonEmptyRootCategories.mockResolvedValue({
    gyokerek: GYOKEREK,
    nevek: new Map(),
    szamok: new Map([
      ["k", 8],
      ["h", 57],
      ["t", 1300],
      ["g", 7],
    ]),
  })
  katAdat.listCategoryIdsWithDescendants.mockResolvedValue(["v", "v1"])
  adat.listProducts.mockResolvedValue({
    response: { products: [], count: 128 },
    nextPage: null,
  })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

/**
 * A NINCS-TALALAT LAP (253:57). MI PIROSIT: ha a fej nem a kerdest tartja a
 * mezoben; ha a tanacs nem nevezi meg a kerdest; ha a tippek nem kereses-
 * linkek; ha a segitseg nem a Hamarosan lapra visz; ha a kartyak nem a menu
 * oldallal biro pontjai, vagy a szamuk nem a reszfara szol; ha egy hibas
 * szamolas nullat ir ki.
 */
describe("a nincs-találat lap", () => {
  it("a fej: cím, a mező a kérdéssel, a keresés a boltra megy", async () => {
    await lap()
    expect(screen.getByTestId("store-page-title").textContent).toBe(
      "Nincs találat",
    )
    const mezo = screen.getByRole("searchbox", { name: "Keresés" })
    expect((mezo as HTMLInputElement).defaultValue).toBe("xyzzypump123")
    expect(mezo.closest("form")?.getAttribute("action")).toBe("/hu/store")
  })

  it("az üres állapot tanácsot és tippeket ad", async () => {
    await lap()
    const doboz = screen.getByTestId("kereses-nincs-talalat")
    expect(within(doboz).getByRole("heading").textContent).toBe(
      "Nem találtunk ilyet",
    )
    expect(doboz.textContent).toContain(
      "Próbáld rövidebb kifejezéssel, márkanévvel, cikkszámmal",
    )
    const tippek = within(screen.getByTestId("kereses-tippek")).getAllByRole(
      "link",
    )
    expect(tippek.map((a) => a.getAttribute("href"))).toEqual([
      "?q=ReefLED",
      "?q=Acropora",
      "?q=Boh%C3%B3chal",
      "?q=KH+teszt",
      "?q=MP40",
    ])
    expect(screen.getByTestId("kereses-segitseg").getAttribute("href")).toBe(
      "/hu/hamarosan/szakerto",
    )
  })

  it("a kategóriák a menü oldallal bíró pontjai, a részfa termékszámával", async () => {
    await lap()
    const kartyak = within(
      screen.getByTestId("kereses-kategoriak"),
    ).getAllByRole("link")
    expect(kartyak.map((a) => [a.getAttribute("href"), a.textContent])).toEqual(
      [
        ["/hu/categories/korallok", "KategóriaKorallok8 termék"],
        ["/hu/categories/halak", "KategóriaHalak57 termék"],
        ["/hu/categories/gerinctelenek", "KategóriaGerinctelenek7 termék"],
        [
          "/hu/categories/vízkezelés---termékek",
          "KategóriaVízkezelés128 termék",
        ],
      ],
    )
    // Az alkategoria szama a reszfara szol, egy termeknyi lekeressel.
    expect(katAdat.listCategoryIdsWithDescendants).toHaveBeenCalledWith("v")
    const [hivas] = adat.listProducts.mock.calls[0]
    expect(hivas.queryParams).toMatchObject({
      category_id: ["v", "v1"],
      limit: 1,
    })
  })

  it("hibás számolásnál a kártya szám nélkül áll, nem nullával", async () => {
    adat.listProducts.mockRejectedValue(new Error("halozati hiba"))
    await lap()
    // Nev szerint, nem hely szerint: a kartyak szama es sorrendje mas
    // allitas dolga.
    const kartya = within(screen.getByTestId("kereses-kategoriak"))
      .getAllByRole("link")
      .find((a) => a.textContent?.includes("Vízkezelés"))
    // A mobil felulcim ("Kategória") a nev elott all; szam nem kovetkezik.
    expect(kartya?.textContent).toBe("KategóriaVízkezelés")
  })

  it("régió nélkül nincs kategória-rész, az üres állapot marad", async () => {
    regio.getRegion.mockResolvedValue(null)
    await lap()
    expect(screen.queryByTestId("kereses-kategoriak")).toBeNull()
    expect(screen.getByTestId("kereses-nincs-talalat")).toBeTruthy()
  })

  it("az angol szegmensen a cím, a tanács, a tippek és a kártyák angolul állnak", async () => {
    render(await NincsTalalatLap({ kereses: "xyzzy", countryCode: "en-hu" }))
    expect(screen.getByTestId("store-page-title").textContent).toBe(
      "No results",
    )
    expect(
      within(screen.getByTestId("kereses-nincs-talalat")).getByRole("heading")
        .textContent,
    ).toBe("We did not find that")
    expect(screen.getByLabelText("Search tips")).toBeTruthy()
    expect(screen.getByTestId("kereses-segitseg").textContent).toBe(
      "Help with searching",
    )
    expect(screen.getByTestId("kereses-kategoriak").textContent).toContain(
      "8 products",
    )
  })
})

/*
  A KERESO NEM VALASZOLT (V3, 2026-12-17: a teszt-backend telepiteskor ~40 masodpercig 503-at adott, a lap "Nincs talalat"-ot mondott).
  MI PIROSIT: ha az elerhetetlen kereso utan a lap azt mondja, hogy nincs ilyen termek; ha a valodi nulla talalat az atmeneti hibat mondja.
*/
describe("NincsTalalatLap, ha a kereso nem valaszolt", () => {
  it("azt mondja, hogy a kereses most nem erheto el, es nem azt, hogy nincs talalat", async () => {
    render(
      await NincsTalalatLap({
        kereses: "Hanna HI780",
        countryCode: "hu",
        elerhetetlen: true,
      }),
    )
    expect(screen.getByTestId("store-page-title")).toHaveTextContent(
      "A keresés most nem érhető el",
    )
    expect(screen.queryByText("Nincs találat")).toBeNull()
    expect(screen.getByText(/Próbáld újra néhány másodperc múlva/)).toBeTruthy()
    cleanup()
    render(await NincsTalalatLap({ kereses: "xyzzy", countryCode: "hu" }))
    expect(screen.getByTestId("store-page-title")).toHaveTextContent(
      "Nincs találat",
    )
  })
})
