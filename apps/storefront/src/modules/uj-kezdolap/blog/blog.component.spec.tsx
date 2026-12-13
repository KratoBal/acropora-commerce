import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu",
}))
const adat = vi.hoisted(() => ({ tartalomLista: vi.fn() }))
vi.mock("@lib/data/tartalom", () => adat)

import Blog from "./index"

const cikk = (n: number, over: Record<string, unknown> = {}) => ({
  kind: "ARTICLE",
  handle: `cikk-${n}`,
  title: `Cikk ${n}`,
  summary: `Bevezető ${n}`,
  cover_image_url: `https://x.test/${n}.jpg`,
  cover_image_alt: `Kép ${n}`,
  published_at: `2026-12-0${n}T00:00:00Z`,
  updated_at: null,
  ...over,
})

beforeEach(() => adat.tartalomLista.mockReset())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/**
 * A NYITOOLDAL "TUDASTAR" BLOKKJA (A v2). MI PIROSIT: ha az angol oldalon megjelenne (a Tudastar csak magyarul letezik); ha egy hiba leallitana az oldalt; ha cikk nelkul uresen allna; ha nem
 * a legfrissebb harom jelenne meg a cikk-oldalra mutato linkkel; ha a bevezeto vagy a datum elveszne; ha a blokk mintaszoveget rajzolna.
 */
describe("Blog", () => {
  it("the English page has no block, and nothing is asked", async () => {
    expect(await Blog({ countryCode: "en-hu" })).toBeNull()
    expect(adat.tartalomLista).not.toHaveBeenCalled()
  })

  it("no articles, or a failing request: no block, no crash", async () => {
    adat.tartalomLista.mockResolvedValueOnce([])
    expect(await Blog({ countryCode: "hu" })).toBeNull()
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    adat.tartalomLista.mockRejectedValueOnce(new Error("503"))
    expect(await Blog({ countryCode: "hu" })).toBeNull()
  })

  it("the newest three, each linking to its Tudástár page, with date and lead", async () => {
    adat.tartalomLista.mockResolvedValue([1, 2, 3, 4].map((n) => cikk(n)))
    render((await Blog({ countryCode: "hu" }))!)
    const sor = screen.getByTestId("uj-blog")
    const kartyak = screen.getAllByTestId("uj-blog-cikk")
    expect(kartyak).toHaveLength(3)
    expect(kartyak.map((k) => k.getAttribute("href"))).toEqual([
      "/hu/tudastar/cikk-4",
      "/hu/tudastar/cikk-3",
      "/hu/tudastar/cikk-2",
    ])
    expect(kartyak[0].textContent).toContain("Cikk 4")
    expect(kartyak[0].textContent).toContain("Bevezető 4")
    expect(sor.textContent).toContain("Tudástár")
    expect(sor.textContent).not.toMatch(/minta/i)
  })

  it("an article without a cover still shows its card", async () => {
    adat.tartalomLista.mockResolvedValue([cikk(1, { cover_image_url: null })])
    render((await Blog({ countryCode: "hu" }))!)
    expect(screen.getAllByTestId("uj-blog-cikk")).toHaveLength(1)
    expect(screen.queryByTestId("uj-blog-kep")).toBeNull()
  })
})
