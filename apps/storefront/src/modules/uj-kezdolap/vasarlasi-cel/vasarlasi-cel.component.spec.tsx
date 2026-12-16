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

import VasarlasiCel, { racsOsztaly, vasarlasiCelSizes } from "./index"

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
 * A SOR ELRENDEZESE (acrobot 72200; Picasso 72199/72215: 3 oszlop 390 px-en tul keskeny, a kepek alig latszanak): TELEFONON vizszintesen gorgetheto sor (scroll-snap), ASZTALON egy oszlop csempenkent (3 csempe = 3 oszlop). MI
 * PIROSIT: ha a telefonos alak nem gorgetheto/snapelo lenne; ha az asztali racs nem a csempek szamat kovetne (a hat oszlopos hat helyett 3 csempere fele ures sor); ha a hat csempe hat oszlopa eltunne.
 */
describe("racsOsztaly", () => {
  it("on a phone a snapping horizontal row, from the desktop breakpoint a grid", () => {
    const o = racsOsztaly(3).split(" ")
    expect(o).toContain("flex")
    expect(o).toContain("snap-x")
    expect(o).toContain("overflow-x-auto")
    expect(o).toContain("small:grid")
    expect(o).toContain("small:overflow-visible")
  })

  it("the desktop columns follow the tile count (3 tiles = 3 columns, six = six)", () => {
    for (const n of [1, 2, 3, 4, 5, 6]) {
      expect(racsOsztaly(n).split(" ")).toContain(`small:grid-cols-${n}`)
    }
    expect(racsOsztaly(9).split(" ")).toContain("small:grid-cols-6")
  })
})

describe("vasarlasiCelSizes (T11)", () => {
  it("150 px on the phone, one column per tile (at most six) from the desktop breakpoint", () => {
    expect(vasarlasiCelSizes(3)).toBe(
      "(min-width: 1440px) 430px, (min-width: 1024px) calc((100vw - 152px) / 3), 150px",
    )
    expect(vasarlasiCelSizes(9)).toBe(vasarlasiCelSizes(6))
    expect(vasarlasiCelSizes(0)).toBe(vasarlasiCelSizes(1))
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
    // a lista osztalya NEM kap kulon `grid`-et telefonon (az egy oszlopos fuggoleges listat adna a gorgetheto sor helyett): a sor `flex`
    const lista = lapok[0]!.closest("ul")!
    expect(lista.className.split(" ")).toContain("flex")
    expect(lista.className.split(" ")).not.toContain("grid")
    // a felirat a kep alján, sötét átmeneten (nem felső sáv), 150 px-es gorgethető csempe
    const felirat = lapok[0]!.querySelector("span")!
    expect(felirat.className).toContain("bottom-0")
    expect(felirat.className).toContain("bg-gradient-to-t")
    expect(felirat.className).not.toContain("top-0")
    expect(lapok[0]!.parentElement!.className).toContain("w-[150px]")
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
