import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({ productShipping: vi.fn() }))
vi.mock("@lib/data/product-shipping", () => adat)
vi.mock("@lib/i18n/vevoi-forditas", async () => {
  const { translator } = await import("@lib/i18n/dictionary")
  return { vevoiForditas: async (l: "hu" | "en") => translator(l) }
})

import A2Szallitas from "./szallitas"

beforeEach(() => {
  adat.productShipping.mockReset()
})
afterEach(cleanup)

/**
 * A SZALLITASI SOROK AZ A V2 LAPON (eedb3e4e). MI PIROSIT: ha a dij vagy a hatar nem a kapott szam lenne; ha az ingyenes hatar nelkuli
 * (nehez) sor "ingyenes" szoveget kapna; ha ures vagy hianyzo valaszbol ures cim maradna; ha az angol lap magyarul irna; ha az osszeg nem forint-alaku.
 */
describe("A2Szallitas", () => {
  it("shows each carrier with its fee and its free threshold, in forints", async () => {
    adat.productShipping.mockResolvedValue([
      { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
      { role: "GLS_NORMAL", amount_huf: 3500, free_from_huf: 50000 },
    ])
    render(await A2Szallitas({ productId: "p", countryCode: "hu" }))
    const fox = screen.getByTestId("a2-szallitas-FOXPOST").textContent ?? ""
    expect(fox).toContain("Foxpost csomagpont")
    expect(fox.replace(/\s/g, "")).toContain("1150Ft")
    expect(fox.replace(/\s/g, "")).toContain("ingyenes30000Ft")
    const gls = (
      screen.getByTestId("a2-szallitas-GLS_NORMAL").textContent ?? ""
    ).replace(/\s/g, "")
    expect(gls).toContain("3500Ft")
    expect(gls).toContain("50000Ft")
    expect(screen.getByRole("heading", { name: "Szállítás" })).toBeTruthy()
  })

  it("a carrier that is never free says only its fee", async () => {
    adat.productShipping.mockResolvedValue([
      { role: "GLS_HEAVY", amount_huf: 4500, free_from_huf: null },
    ])
    render(await A2Szallitas({ productId: "p", countryCode: "hu" }))
    const sor = screen.getByTestId("a2-szallitas-GLS_HEAVY").textContent ?? ""
    expect(sor.replace(/\s/g, "")).toContain("4500Ft")
    expect(sor).not.toContain("ingyenes")
  })

  it("nothing at all, not an empty heading, when there is no line or no answer", async () => {
    adat.productShipping.mockResolvedValue([])
    expect(await A2Szallitas({ productId: "p", countryCode: "hu" })).toBeNull()
    adat.productShipping.mockResolvedValue(null)
    expect(await A2Szallitas({ productId: "p", countryCode: "hu" })).toBeNull()
  })

  it("the English page speaks English", async () => {
    adat.productShipping.mockResolvedValue([
      { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
    ])
    render(await A2Szallitas({ productId: "p", countryCode: "en-hu" }))
    expect(screen.getByRole("heading", { name: "Shipping" })).toBeTruthy()
    expect(screen.getByTestId("a2-szallitas-FOXPOST").textContent).toContain(
      "Foxpost parcel point",
    )
  })
})
