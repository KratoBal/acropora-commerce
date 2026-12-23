import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu",
}))
const adat = vi.hoisted(() => ({ mostErkezett: vi.fn(), getRegion: vi.fn() }))
vi.mock("@lib/data/regions", () => ({ getRegion: adat.getRegion }))
vi.mock("@modules/uj-kezdolap/termek-kartya", () => ({
  default: ({ product }: { product: { title: string } }) => (
    <span>{product.title}</span>
  ),
}))

import MostErkezettSor from "./index"

/** The row as the page renders it: with the products the page asked for. */
const MostErkezett = async ({ countryCode }: { countryCode: string }) =>
  MostErkezettSor({ countryCode, termekek: await adat.mostErkezett() })

beforeEach(() => {
  adat.mostErkezett.mockReset()
  adat.getRegion.mockReset().mockResolvedValue({ id: "reg_1" })
})
afterEach(cleanup)

/**
 * A "MOST ERKEZETT" SOR (A v2). MI PIROSIT: ha termek nelkul is kirajzolna a cimet; ha a felirat a beerkezes napjat allitana (az adat a LETREHOZASE); ha egy termek kimaradna; ha a regio nelkuli
 * hivas kivetelt dobna.
 */
describe("MostErkezett", () => {
  it("no products, or no region: the row is absent", async () => {
    adat.mostErkezett.mockResolvedValue([])
    expect(await MostErkezett({ countryCode: "hu" })).toBeNull()
    adat.mostErkezett.mockResolvedValue([
      { termek: { id: "p", title: "X" }, erkezett: null },
    ])
    adat.getRegion.mockResolvedValue(null)
    expect(await MostErkezett({ countryCode: "hu" })).toBeNull()
  })

  it("every product with the creation-based badge, never an arrival-day claim", async () => {
    adat.mostErkezett.mockResolvedValue([
      { termek: { id: "a", title: "Joe's Mango Garden" }, erkezett: null },
      { termek: { id: "b", title: "Tubastrea" }, erkezett: null },
    ])
    render((await MostErkezett({ countryCode: "hu" }))!)
    const sor = screen.getByTestId("uj-most-erkezett")
    expect(sor.textContent).toContain("Joe's Mango Garden")
    expect(sor.textContent).toContain("Tubastrea")
    expect(sor.textContent).toContain("Új a boltban")
    expect(sor.textContent).not.toMatch(/Beérkezett/)
  })

  /** A JELZO MONDATKEZDO, NEM NAGYBETUS, NEM RITKITOTT (Picasso 72215; Balazs: ugyanazok a betuk mindenhol). MI PIROSIT: ha a jelzo ujra uppercase/tracking osztalyt kapna, vagy a regi 11 px-et. */
  it("the badge is sentence case in the label role, never capitals or spaced", async () => {
    adat.mostErkezett.mockResolvedValue([
      { termek: { id: "a", title: "Joe's Mango Garden" }, erkezett: null },
    ])
    render((await MostErkezett({ countryCode: "hu" }))!)
    const jelzo = screen.getByText("Új a boltban")
    expect(jelzo.className).toContain("text-label")
    expect(jelzo.className).not.toMatch(/uppercase|tracking-|text-\[11px\]/)
  })

  /** A "OSSZES ELOALLAT" LINK TINTA-SZINU, ALAHUZOTT (Picasso 72270: a narancs csak a fo muvelet; #c94f14 a #f1f4f7-en ~4,1:1, kis szovegnek kevés). MI PIROSIT: ha a link ujra narancs/barna lenne. */
  it("the all-link is the ink-coloured underlined link, not orange", async () => {
    adat.mostErkezett.mockResolvedValue([
      { termek: { id: "a", title: "Joe's Mango Garden" }, erkezett: null },
    ])
    render((await MostErkezett({ countryCode: "hu" }))!)
    const link = screen.getByText(/→/)
    expect(link.className).toContain("text-tk-ink")
    expect(link.className).toContain("underline")
    expect(link.className).not.toMatch(/(^| )text-(a2-orange|tk-accent)/)
  })

  it("with an arrival day the badge says that day, in the page's language, and never 'new in the shop'", async () => {
    adat.mostErkezett.mockResolvedValue([
      {
        termek: { id: "a", title: "Joe's Mango Garden" },
        erkezett: "2026-12-12",
      },
      { termek: { id: "b", title: "Tubastrea" }, erkezett: "2026-12-10" },
    ])
    render((await MostErkezett({ countryCode: "hu" }))!)
    const sor = screen.getByTestId("uj-most-erkezett")
    expect(sor.textContent).toContain("Beérkezett dec. 12.")
    expect(sor.textContent).toContain("Beérkezett dec. 10.")
    expect(sor.textContent).not.toContain("Új a boltban")
    cleanup()
    render((await MostErkezett({ countryCode: "en-hu" }))!)
    expect(screen.getByTestId("uj-most-erkezett").textContent).toContain(
      "Arrived 12 Dec",
    )
  })
})
