import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu",
}))

import KategoriaOszlop from "./index"

afterEach(cleanup)

/** A KATEGORIA-OSZLOP (A v2). MI PIROSIT: ha ures lista is kirajzolna egy ures dobozt; ha a sor nem a kategoria-lapra mutat; ha a darabszam vagy a nev elveszne; ha az also "Osszes kategoria" sor nem a `/kategoriak` oldalra vinne. */
describe("KategoriaOszlop", () => {
  it("nothing for an empty list", () => {
    const { container } = render(
      <KategoriaOszlop sorok={[]} countryCode="hu" />,
    )
    expect(container.firstChild).toBeNull()
  })

  it("a row per category with its count, linking to the category page", () => {
    render(
      <KategoriaOszlop
        countryCode="hu"
        sorok={[
          { id: "1", nev: "Halak", handle: "halak", darab: 126 },
          { id: "2", nev: "Korallok", handle: "korallok", darab: 8 },
        ]}
      />,
    )
    const oszlop = screen.getByTestId("uj-kategoria-oszlop")
    const linkek = oszlop.querySelectorAll("a")
    // a ket kategoria, es alul az "Osszes kategoria" oldal
    expect(linkek).toHaveLength(3)
    expect(linkek[2].getAttribute("href")).toBe("/hu/kategoriak")
    expect(linkek[2].textContent).toContain("Összes kategória")
    expect(linkek[0].getAttribute("href")).toBe("/hu/categories/halak")
    expect(linkek[0].textContent).toContain("Halak")
    expect(linkek[0].textContent).toContain("126")
  })
})
