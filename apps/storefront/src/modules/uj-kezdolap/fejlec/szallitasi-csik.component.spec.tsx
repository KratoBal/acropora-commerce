import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({ shippingLinesOfClass: vi.fn() }))
vi.mock("@lib/data/product-shipping", () => adat)

import { translator } from "@lib/i18n/dictionary"

import SzallitasiCsik from "./szallitasi-csik"

beforeEach(() => adat.shippingLinesOfClass.mockReset())
afterEach(cleanup)

const FOX = { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 }
const GLS = { role: "GLS_NORMAL", amount_huf: 3500, free_from_huf: 50000 }
const csik = async (nyelv: "hu" | "en" = "hu") =>
  render(await SzallitasiCsik({ t: translator(nyelv) }))
const tiszta = (e: Element) => (e.textContent ?? "").replace(/\s/g, "")

/**
 * A FEJLEC INGYENES-SZALLITAS CSIKJA (A v2, a mockup alsavja). MI PIROSIT: ha nem az OSZTALY (normal) sorait kerdezne; ha nem a legalacsonyabb hatar es a futarja allna a csikban; ha hatar nelkul, valasz nelkul vagy hiba eseten kitalalt mondat jelenne meg; ha az angol oldal
 * magyarul irna.
 */
describe("a fejléc szállítási csíkja", () => {
  it("states the lowest threshold with its carrier, from the normal class", async () => {
    adat.shippingLinesOfClass.mockResolvedValue([GLS, FOX])
    await csik()
    expect(adat.shippingLinesOfClass).toHaveBeenCalledWith("NORMAL")
    expect(tiszta(screen.getByTestId("uj-szallitasi-csik"))).toBe(
      "Ingyenesszállítás30000Ftfelett(Foxpostcsomagpont)",
    )
  })

  it("nothing without a threshold or without an answer", async () => {
    adat.shippingLinesOfClass.mockResolvedValue([
      { role: "GLS_HEAVY", amount_huf: 4500, free_from_huf: null },
    ])
    expect((await csik()).container.firstChild).toBeNull()
    cleanup()
    adat.shippingLinesOfClass.mockResolvedValue(null)
    expect((await csik()).container.firstChild).toBeNull()
  })

  it("the English page speaks English", async () => {
    adat.shippingLinesOfClass.mockResolvedValue([FOX])
    await csik("en")
    const szoveg = screen.getByTestId("uj-szallitasi-csik").textContent ?? ""
    expect(szoveg).toContain("Free shipping from")
    expect(szoveg).toContain("Foxpost parcel point")
  })
})
