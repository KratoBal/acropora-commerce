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

  it("the English page says it in English", () => {
    render(<SzolgaltatasSav countryCode="en-hu" />)
    const szoveg = screen.getByTestId("uj-szolgaltatas-sav").textContent ?? ""
    expect(szoveg).toContain("Expert advice")
    expect(szoveg).not.toContain("Szaktanácsadás")
  })
})
