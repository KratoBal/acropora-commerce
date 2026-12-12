import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu",
}))
const adat = vi.hoisted(() => ({ mostErkezett: vi.fn(), getRegion: vi.fn() }))
vi.mock("@lib/data/uj-kezdolap", () => ({ mostErkezett: adat.mostErkezett }))
vi.mock("@lib/data/regions", () => ({ getRegion: adat.getRegion }))
vi.mock("@modules/products/components/product-preview", () => ({
  default: ({ product }: { product: { title: string } }) => (
    <span>{product.title}</span>
  ),
}))

import MostErkezett from "./index"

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
    adat.mostErkezett.mockResolvedValue([{ id: "p", title: "X" }])
    adat.getRegion.mockResolvedValue(null)
    expect(await MostErkezett({ countryCode: "hu" })).toBeNull()
  })

  it("every product with the creation-based badge, never an arrival-day claim", async () => {
    adat.mostErkezett.mockResolvedValue([
      { id: "a", title: "Joe's Mango Garden" },
      { id: "b", title: "Tubastrea" },
    ])
    render((await MostErkezett({ countryCode: "hu" }))!)
    const sor = screen.getByTestId("uj-most-erkezett")
    expect(sor.textContent).toContain("Joe's Mango Garden")
    expect(sor.textContent).toContain("Tubastrea")
    expect(sor.textContent).toContain("Új a boltban")
    expect(sor.textContent).not.toMatch(/Beérkezett/)
  })
})
