import { readFileSync } from "node:fs"
import { join } from "node:path"

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { TartalomListaElem } from "@lib/data/tartalom"

import { TartalomLista } from "./tartalom-lista"

vi.mock("next/navigation", () => ({ useParams: () => ({ countryCode: "hu" }) }))

afterEach(cleanup)

const elem = (n: number): TartalomListaElem => ({
  kind: "ARTICLE",
  handle: `cikk-${n}`,
  title: `Cikk ${n}`,
  summary: `Bevezető ${n}`,
  cover_image_url: null,
  cover_image_alt: null,
  published_at: "2024-05-31T22:30:00.000Z",
  updated_at: null,
})

/**
 * A TUDASTAR LISTAJA AZ A V2 NEZETBEN (a kapcsolo mogott; az oldal dont). MI PIROSIT: ha a kapcsolo nelkul (`a2` hamis) a regi lista valtozna; ha az A v2-ben a cikkek nem a fooldal kartyaja szerint (harom oszlop, a cikk cimere mutato kartya, datum, bevezeto) allnanak;
 * ha az ures lista toros oldal lenne; ha az oldal nem a pontos `true` kapcsolotol fuggne.
 */
describe("a Tudástár listája az A v2 nézetben", () => {
  it("without `a2` the old list: the single narrow column, the old frame", () => {
    render(<TartalomLista cikkek={[elem(1), elem(2)]} />)
    expect(screen.getByTestId("tudastar-lista").className).toContain(
      "max-w-[860px]",
    )
    expect(screen.queryByTestId("tudastar-cim")).toBeNull()
  })

  it("with `a2` the home page's cards in a three-column grid, each to its own address, with date and summary", () => {
    render(<TartalomLista cikkek={[elem(1), elem(2), elem(3)]} a2 />)
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Tudástár",
    )
    const lista = screen.getByRole("list")
    expect(lista.className).toContain("small:grid-cols-3")
    const kartyak = screen.getAllByTestId("tudastar-cikk")
    expect(kartyak.map((k) => k.getAttribute("href"))).toEqual([
      "/hu/tudastar/cikk-1",
      "/hu/tudastar/cikk-2",
      "/hu/tudastar/cikk-3",
    ])
    expect(kartyak[0]!.textContent).toContain("Bevezető 1")
    expect(kartyak[0]!.textContent).toContain("2024")
  })

  it("an empty list is the dictionary's own line, not a broken page", () => {
    render(<TartalomLista cikkek={[]} a2 />)
    expect(screen.getByTestId("tudastar-ures").textContent).toBe(
      "A Tudástárban még nincs cikk.",
    )
  })

  it("the page asks for the A v2 look from the exact switch (read at run time)", () => {
    const oldal = readFileSync(
      join(__dirname, "../../app/[countryCode]/(main)/tudastar/page.tsx"),
      "utf-8",
    )
    expect(oldal).toMatch(/a2=\{a2Aktiv\(process\.env\)\}/)
  })
})

/** No page linked to the troubleshooting guides (test shop walk, 2026-12-24). FAILS IF either look of the list loses the link. */
describe("the way to the troubleshooting guides", () => {
  it.each([false, true])("stands on the list (a2: %s)", (a2) => {
    render(<TartalomLista cikkek={[elem(1)]} a2={a2} />)
    expect(screen.getByTestId("tudastar-mi-a-gond").getAttribute("href")).toBe(
      "/hu/mi-a-gond",
    )
  })
})
