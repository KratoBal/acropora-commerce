import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { CEG, CEG_NYITVA } from "@lib/ceg"

import SzolgaltatasSav from "./index"

afterEach(cleanup)

/**
 * A SZOLGALTATAS-SAV (A v2). MI PIROSIT: ha negynel kevesebb csempe all; ha a szemelyes atvetel cime vagy nyitvatartasa nem a CEG egyetlen forrasabol jon (eltero cim a lableccel);
 * ha az angol oldal magyar szoveget mutat.
 */
describe("SzolgaltatasSav", () => {
  it("four tiles; the pickup tile carries the company's own address and opening days", () => {
    render(<SzolgaltatasSav countryCode="hu" />)
    const sav = screen.getByTestId("uj-szolgaltatas-sav")
    expect(sav.children).toHaveLength(4)
    expect(sav.textContent).toContain(CEG.cim)
    for (const nap of CEG_NYITVA) expect(sav.textContent).toContain(nap)
    expect(sav.textContent).toContain("Szaktanácsadás")
  })

  /** WHAT TURNS THIS RED: a switched-off carrier still named on the home page; the home delivery promised when only a pickup point is left; the tile kept with no carrier. */
  it.each([
    [
      "everything on",
      ["GLS_HOME", "GLS_POINT", "FOXPOST"],
      "Foxpost és GLS szállításCsomagpontra és házhoz; a díjat a pénztárban látod.",
    ],
    [
      "no Foxpost",
      ["GLS_HOME", "GLS_POINT"],
      "GLS szállításCsomagpontra és házhoz; a díjat a pénztárban látod.",
    ],
    ["Foxpost only", ["FOXPOST"], "Foxpost szállítás"],
    ["GLS courier only", ["GLS_HOME"], "GLS szállítás"],
    [
      "the shop did not answer",
      null,
      "Foxpost és GLS szállításCsomagpontra és házhoz; a díjat a pénztárban látod.",
    ],
  ])("the shipping tile: %s", (_nev, modok, vart) => {
    render(<SzolgaltatasSav countryCode="hu" modok={modok} />)
    const sav = screen.getByTestId("uj-szolgaltatas-sav")
    expect(sav.children).toHaveLength(4)
    expect(sav.children[1].textContent).toBe(vart)
  })

  it("no carrier at all: no shipping tile", () => {
    render(<SzolgaltatasSav countryCode="hu" modok={["PICKUP"]} />)
    const sav = screen.getByTestId("uj-szolgaltatas-sav")
    expect(sav.children).toHaveLength(3)
    expect(sav.textContent).not.toMatch(/GLS|Foxpost/)
  })

  it("the English page says it in English", () => {
    render(<SzolgaltatasSav countryCode="en-hu" />)
    const szoveg = screen.getByTestId("uj-szolgaltatas-sav").textContent ?? ""
    expect(szoveg).toContain("Expert advice")
    expect(szoveg).not.toContain("Szaktanácsadás")
  })
})
