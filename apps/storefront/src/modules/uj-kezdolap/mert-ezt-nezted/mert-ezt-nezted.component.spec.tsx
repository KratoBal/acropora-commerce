import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu",
}))
const adat = vi.hoisted(() => ({ megnezettKiegeszitok: vi.fn() }))
vi.mock("@lib/data/uj-kezdolap-megnezett", () => adat)

import { MEGNEZETT_KULCS } from "@lib/util/megnezett"

import MertEztNezted from "./index"

beforeEach(() => {
  adat.megnezettKiegeszitok.mockReset()
  window.localStorage.clear()
})
afterEach(cleanup)

/**
 * A "MERT EZT NEZTED" SOR (A v2; acrobot 71375: bongeszobol, ures elozmenynel rejtve). MI PIROSIT: ha ures elozmenynel mégis lekerdezne vagy cimet rajzolna; ha nem az UTOLSO megnezett termeket
 * kerdezne; ha kiegeszito nelkuli termeknel ures sor maradna; ha a termek neve nem a cimben allna; ha egy hibas valasz kivetelt dobna a lapra.
 */
describe("MertEztNezted", () => {
  it("empty history: nothing is asked, nothing is shown", () => {
    const { container } = render(<MertEztNezted countryCode="hu" />)
    expect(adat.megnezettKiegeszitok).not.toHaveBeenCalled()
    expect(container.firstChild).toBeNull()
  })

  it("asks for the LAST viewed product and shows its accessories under its name", async () => {
    window.localStorage.setItem(
      MEGNEZETT_KULCS,
      JSON.stringify([
        { handle: "utolso", title: "Utolsó" },
        { handle: "regi", title: "Régi" },
      ]),
    )
    adat.megnezettKiegeszitok.mockResolvedValue({
      cim: "Fauna Marin Phos 0,04",
      termekek: [
        {
          id: "p1",
          handle: "tesztkeszlet",
          title: "Teszt készlet",
          thumbnail: null,
          ar: "4 300 Ft",
        },
      ],
    })
    render(<MertEztNezted countryCode="hu" />)
    const sor = await screen.findByTestId("uj-mert-ezt-nezted")
    expect(adat.megnezettKiegeszitok).toHaveBeenCalledWith("utolso", "hu")
    expect(sor.textContent).toContain(
      "Mert a Fauna Marin Phos 0,04 terméket nézted",
    )
    expect(sor.textContent).toContain("Teszt készlet")
    expect(sor.textContent).toContain("4 300 Ft")
    expect(sor.querySelector("a")?.getAttribute("href")).toBe(
      "/hu/products/tesztkeszlet",
    )
  })

  it("a product without accessories, or a failing answer, shows nothing", async () => {
    window.localStorage.setItem(
      MEGNEZETT_KULCS,
      JSON.stringify([{ handle: "x", title: "X" }]),
    )
    adat.megnezettKiegeszitok.mockResolvedValue(null)
    const { container, rerender } = render(<MertEztNezted countryCode="hu" />)
    await waitFor(() =>
      expect(adat.megnezettKiegeszitok).toHaveBeenCalledTimes(1),
    )
    expect(container.firstChild).toBeNull()
    adat.megnezettKiegeszitok.mockRejectedValue(new Error("503"))
    rerender(<MertEztNezted countryCode="en-hu" />)
    await waitFor(() =>
      expect(adat.megnezettKiegeszitok).toHaveBeenCalledTimes(2),
    )
    expect(container.firstChild).toBeNull()
  })
})
