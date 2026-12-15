import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/kategoriak",
}))

import { OsszesKategoriaLap } from "./index"
import type { KategoriaCsoport } from "./csoportok"
import type { Csempe } from "../templates/commerce/kategoria-csempek.data"
import type { FaCsomopont } from "./fa"

afterEach(cleanup)

const gyoker = (
  id: string,
  nev: string,
  darab: number | null = null,
): FaCsomopont => ({ id, nev, handle: id, darab, gyerekek: [] })
const csempe = (
  id: string,
  nev: string,
  over: Partial<Csempe> = {},
): Csempe => ({
  id,
  nev,
  href: `/categories/${id}`,
  kep: null,
  alkategoriak: [],
  ...over,
})
const csoport = (g: FaCsomopont, csempek: Csempe[] = []): KategoriaCsoport => ({
  gyoker: g,
  csempek,
})

/**
 * AZ "OSSZES KATEGORIA" OLDAL (card adf9ee85; Balazs 2026-12-15: csempes szerkezet, mint a kategoria-lapon). MI PIROSIT: ha ures csoportlistanal nem a mondat allna; ha egy gyoker nem szakasz-cim lenne a termekszamaval, a sajat lapjara
 * mutato linkkel; ha a gyerekek ujra sima szoveges listaban allnak a csempe-racs helyett; ha egy csempe nem a sajat lapjara mutat, nem hordozna a kepet, vagy a rahuzas-lista (az alkategoriak) elveszne; ha egy gyerek nelkuli gyokernek ures racsa lenne.
 */
describe("OsszesKategoriaLap", () => {
  it("an empty list says so", () => {
    render(<OsszesKategoriaLap csoportok={[]} countryCode="hu" />)
    expect(screen.getByTestId("osszes-kategoria-ures").textContent).toContain(
      "Jelenleg nincs megjeleníthető kategória.",
    )
  })

  it("a section per root with its count and link, the children as TILES (not a text list)", () => {
    render(
      <OsszesKategoriaLap
        countryCode="hu"
        csoportok={[
          csoport(gyoker("halak", "Halak", 12)),
          csoport(gyoker("termekek", "Termékek", 500), [
            csempe("vilagitas", "Világítás", {
              kep: "https://kep.example/v.jpg",
              alkategoriak: [
                { id: "led", nev: "LED", href: "/categories/led" },
                { id: "mini", nev: "Mini", href: "/categories/mini" },
              ],
            }),
            csempe("szuro", "Szűrés"),
          ]),
        ]}
      />,
    )
    const csoportok = screen.getAllByTestId("osszes-kategoria-csoport")
    expect(csoportok).toHaveLength(2)
    expect(csoportok[0]!.querySelector("h2")!.textContent).toContain(
      "12 termék",
    )
    // a gyerek nelkuli gyokernek nincs racsa
    expect(within(csoportok[0]!).queryByTestId("kategoria-csempek")).toBeNull()
    const racs = within(csoportok[1]!).getByTestId("kategoria-csempek")
    const csempek = within(racs).getAllByTestId("kategoria-csempe")
    expect(csempek).toHaveLength(2)
    // a csempe a sajat lapjara mutat, a kepe ott van, a rahuzas-listaja (alkategoriak) a csempe alatt
    const elso = csempek[0]!
    expect(
      within(elso)
        .getAllByRole("link", { hidden: true })
        .map((a) => [a.textContent, a.getAttribute("href")]),
    ).toEqual([
      ["Világítás", "/hu/categories/vilagitas"],
      ["LED", "/hu/categories/led"],
      ["Mini", "/hu/categories/mini"],
    ])
    expect(
      within(elso).getByTestId("kategoria-csempe-kep").getAttribute("src"),
    ).toBe("https://kep.example/v.jpg")
    expect(within(csempek[1]!).queryByTestId("kategoria-csempe-kep")).toBeNull()
    expect(
      within(csempek[1]!).getByTestId("kategoria-csempe-nincs-kep"),
    ).toBeTruthy()
    // a gyoker cime a sajat kategoria-lapjara mutat
    expect(csoportok[1]!.querySelector("h2 a")!.getAttribute("href")).toBe(
      "/hu/categories/termekek",
    )
  })
})
