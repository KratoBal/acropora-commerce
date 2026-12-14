import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/kategoriak",
}))

import { OsszesKategoriaLap } from "./index"
import type { FaCsomopont } from "./fa"

afterEach(cleanup)

const cs = (
  id: string,
  nev: string,
  gyerekek: FaCsomopont[] = [],
  darab: number | null = null,
): FaCsomopont => ({ id, nev, handle: id, darab, gyerekek })

/**
 * AZ "OSSZES KATEGORIA" OLDAL (card adf9ee85). MI PIROSIT: ha ures fanal nem a mondat allna; ha egy gyoker nem szakasz-cim lenne a
 * termekszamaval; ha egy szint (gyerek, unoka, mely szint) nem a sajat kategoria-lapjara mutatna, vagy kimaradna.
 */
describe("OsszesKategoriaLap", () => {
  it("an empty tree says so", () => {
    render(<OsszesKategoriaLap fa={[]} countryCode="hu" />)
    expect(screen.getByTestId("osszes-kategoria-ures").textContent).toContain(
      "Jelenleg nincs megjeleníthető kategória.",
    )
  })

  it("a section per root with its count, every level linking to its category page", () => {
    render(
      <OsszesKategoriaLap
        countryCode="hu"
        fa={[
          cs("halak", "Halak", [], 12),
          cs(
            "termekek",
            "Termékek",
            [
              cs("vilagitas", "Világítás", [
                cs("led", "LED", [cs("mini", "Mini")]),
              ]),
            ],
            500,
          ),
        ]}
      />,
    )
    const csoportok = screen.getAllByTestId("osszes-kategoria-csoport")
    expect(csoportok).toHaveLength(2)
    expect(csoportok[0]!.querySelector("h2")!.textContent).toContain(
      "12 termék",
    )
    const linkek = Array.from(csoportok[1]!.querySelectorAll("a")).map((a) => [
      a.textContent,
      a.getAttribute("href"),
    ])
    expect(linkek).toEqual([
      ["Termékek", "/hu/categories/termekek"],
      ["Világítás", "/hu/categories/vilagitas"],
      ["LED", "/hu/categories/led"],
      ["Mini", "/hu/categories/mini"],
    ])
  })
})
