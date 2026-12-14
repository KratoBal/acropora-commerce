import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@lib/i18n/vevoi-forditas", async () => {
  const { translator } = await import("@lib/i18n/dictionary")
  return { vevoiForditas: async (l: "hu" | "en") => translator(l) }
})

import { CEG, CEG_NYITVA } from "@lib/ceg"

import EloAllatAtvetel from "./elo-allat-atvetel"

afterEach(cleanup)

/**
 * A "CSAK SZEMELYES ATVETEL" DOBOZ (elo allat, A v2; acrobot 71833). MI PIROSIT: ha a nyitvatartas vagy a cim nem a ceg adata lenne (kitalalt ora a lapon); ha a doboz cime nem mondana ki, hogy csak szemelyes atvetel van; ha az angol oldal magyarul irna;
 * ha a doboz szallitasi sort vagy "ingyenes" szot hordozna.
 */
describe("EloAllatAtvetel", () => {
  it("says personal pickup only, with the company's hours and address, no shipping words", async () => {
    render(await EloAllatAtvetel({ countryCode: "hu" }))
    const doboz = screen.getByTestId("a2-elo-allat-atvetel")
    expect(screen.getByRole("heading").textContent).toBe(
      "Csak személyes átvétel, a budapesti boltban",
    )
    expect(doboz.textContent).toContain(CEG_NYITVA.join(", "))
    expect(doboz.textContent).toContain(CEG.cim)
    expect(doboz.textContent).toContain("Élő állatot nem szállítunk")
    expect(doboz.textContent).not.toMatch(/ingyenes|Ft/i)
  })

  it("the English page speaks English", async () => {
    render(await EloAllatAtvetel({ countryCode: "en-hu" }))
    const szoveg = screen.getByTestId("a2-elo-allat-atvetel").textContent ?? ""
    expect(szoveg).toContain("In-store pickup only")
    expect(szoveg).toContain("We do not ship live animals")
  })
})
