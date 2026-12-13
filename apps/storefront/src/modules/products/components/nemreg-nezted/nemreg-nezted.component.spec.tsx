import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu",
}))
const adat = vi.hoisted(() => ({ megnezettKartyak: vi.fn() }))
vi.mock("@lib/data/megnezett-termekek", () => adat)

import { MEGNEZETT_KULCS } from "@lib/util/megnezett"

import NemregNezted from "./index"

beforeEach(() => {
  adat.megnezettKartyak.mockReset()
  window.localStorage.clear()
})
afterEach(cleanup)

const tarol = (handles: string[]) =>
  window.localStorage.setItem(
    MEGNEZETT_KULCS,
    JSON.stringify(handles.map((h) => ({ handle: h, title: h }))),
  )

/**
 * A "NEMREG NEZTED" SOR A TERMEKOLDALON (A v2). MI PIROSIT: ha ures elozmenynel vagy csak a mostani termekkel lekerdezne vagy sort rajzolna; ha a mostani termek handle-je is elmenne; ha a bongeszo sorrendje
 * elveszne; ha a hibas valasz kivetelt dobna; ha a termekek a cimmel es arral nem jelennenek meg.
 */
describe("NemregNezted", () => {
  it("empty history, or only this product: nothing asked, nothing shown", () => {
    const { container } = render(
      <NemregNezted countryCode="hu" aktualisHandle="a" />,
    )
    tarol(["a"])
    cleanup()
    const masodik = render(<NemregNezted countryCode="hu" aktualisHandle="a" />)
    expect(adat.megnezettKartyak).not.toHaveBeenCalled()
    expect(container.firstChild).toBeNull()
    expect(masodik.container.firstChild).toBeNull()
  })

  it("asks for the other products in the browser's order, and shows them with name and price", async () => {
    tarol(["b", "a", "c"])
    adat.megnezettKartyak.mockResolvedValue([
      {
        id: "pb",
        handle: "b",
        title: "B termék",
        thumbnail: null,
        ar: "1 000 Ft",
      },
      { id: "pc", handle: "c", title: "C termék", thumbnail: null, ar: null },
    ])
    render(<NemregNezted countryCode="hu" aktualisHandle="a" />)
    const sor = await screen.findByTestId("nemreg-nezted")
    expect(adat.megnezettKartyak).toHaveBeenCalledWith(["b", "c"], "hu")
    expect(sor.textContent).toContain("Nemrég nézted")
    expect(sor.textContent).toContain("B termék")
    expect(sor.textContent).toContain("1 000 Ft")
    expect(sor.querySelector("a")?.getAttribute("href")).toBe("/hu/termek/b")
  })

  it("a failing or empty answer shows nothing", async () => {
    tarol(["b"])
    adat.megnezettKartyak.mockRejectedValue(new Error("503"))
    const { container } = render(
      <NemregNezted countryCode="hu" aktualisHandle="a" />,
    )
    await waitFor(() => expect(adat.megnezettKartyak).toHaveBeenCalled())
    expect(container.firstChild).toBeNull()
  })
})
