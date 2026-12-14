import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu",
}))
const adat = vi.hoisted(() => ({ vasarlasiCel: vi.fn() }))
vi.mock("@lib/data/uj-kezdolap", () => adat)
vi.mock("@lib/i18n/vevoi-forditas", async () => {
  const { translator } = await import("@lib/i18n/dictionary")
  return { vevoiForditas: async (l: "hu" | "en") => translator(l) }
})

import VasarlasiCel, { racsOsztaly } from "./index"

beforeEach(() => adat.vasarlasiCel.mockReset())
afterEach(cleanup)

const csempe = (kulcs: string, felirat: string, handle: string) => ({
  kulcs,
  felirat,
  handle,
  kep: `https://x.test/${handle}.jpg`,
})

/**
 * A VASARLASI CEL SOR (A v2, acrobot 71662). MI PIROSIT: ha a csempe nem a kategoria oldalara (`/categories/{handle}`) vinne; ha a felirat vagy a kep elveszne; ha csempe nelkul ures cim maradna; ha az angol
 * oldal magyarul irna; ha a kep nem az adott kategoria termekeve lenne (a kapott cim).
 */
/**
 * A RACS A CSEMPEK SZAMA SZERINT (acrobot 72200; Picasso 72199: 3 csempe a hat helyett asztalon fele ures, telefonon a harmadik arvan). MI PIROSIT: ha 3 csempe nem 3 oszlop minden meretben; ha paros darab telefonon nem 2 oszlop;
 * ha paratlan (1, 5) darabnal az utolso nem fog at ket telefon-oszlopot; ha hat csempenel a hat oszlopos asztali sor eltunne.
 */
describe("racsOsztaly", () => {
  it("3 tiles are 3 columns everywhere, with no spanning tile", () => {
    const o = racsOsztaly(3)
    // a telefon-osztaly a sor ELEJEN all, nem az asztali `small:grid-cols-3` reszlete
    expect(o.split(" ")).toContain("grid-cols-3")
    expect(o.split(" ")).toContain("small:grid-cols-3")
    expect(o).not.toContain("col-span")
  })

  it("an even count is two phone columns and one desktop row", () => {
    expect(racsOsztaly(2)).toBe("grid-cols-2 small:grid-cols-2")
    expect(racsOsztaly(4)).toBe("grid-cols-2 small:grid-cols-4")
    expect(racsOsztaly(6)).toBe("grid-cols-2 small:grid-cols-6")
  })

  it("an odd count (1, 5) lets the last tile span both phone columns, not on a desktop", () => {
    for (const n of [1, 5]) {
      const o = racsOsztaly(n)
      expect(o).toContain("[&>li:last-child]:col-span-2")
      expect(o).toContain("small:[&>li:last-child]:col-span-1")
    }
  })
})

describe("VasarlasiCel", () => {
  it("each tile: the category link, the photo of its category, the goal on the bar", async () => {
    adat.vasarlasiCel.mockResolvedValue([
      csempe("sps", "ujKezdolap.goalSps", "sps"),
      csempe("halak", "ujKezdolap.goalFish", "halak"),
    ])
    render(await VasarlasiCel({ countryCode: "hu" }))
    const lapok = screen.getAllByTestId("uj-vasarlasi-cel-csempe")
    expect(lapok.map((a) => a.getAttribute("href"))).toEqual([
      "/hu/categories/sps",
      "/hu/categories/halak",
    ])
    expect(lapok[0]!.querySelector("img")?.getAttribute("src")).toBe(
      "https://x.test/sps.jpg",
    )
    expect(lapok.map((a) => a.textContent)).toEqual(["SPS", "Halak"])
    expect(
      screen.getByRole("heading", { name: "Vásárlási cél szerint" }),
    ).toBeTruthy()
  })

  it("nothing at all without tiles, not an empty heading", async () => {
    adat.vasarlasiCel.mockResolvedValue([])
    expect(await VasarlasiCel({ countryCode: "hu" })).toBeNull()
  })

  it("the English page speaks English", async () => {
    adat.vasarlasiCel.mockResolvedValue([
      csempe("halak", "ujKezdolap.goalFish", "halak"),
    ])
    render(await VasarlasiCel({ countryCode: "en-hu" }))
    expect(screen.getByRole("heading", { name: "Shop by goal" })).toBeTruthy()
    expect(screen.getByTestId("uj-vasarlasi-cel-csempe").textContent).toBe(
      "Fish",
    )
  })
})
