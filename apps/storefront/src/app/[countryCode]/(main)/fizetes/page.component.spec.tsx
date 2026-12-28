import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const bolt = vi.hoisted(() => ({ valasz: vi.fn() }))
vi.mock("@lib/data/product-shipping", () => ({
  szallitasiOsztalyValasz: bolt.valasz,
}))

import FizetesOldal, { generateMetadata } from "./page"

const COD = ["ONLINE_CARD", "COD"]
const valasz = (sorok: unknown[]) => ({
  sorok,
  utanvetDijHuf: 450,
  fizetesiSzabalyok: { GLS_NORMAL: COD, FOXPOST: COD, GLS_HEAVY: COD },
  vegyesKosarKartya: false,
  // Foxpost and the GLS point are switched off in the Admin
  kinaltModok: ["GLS_HOME", "GLS_HEAVY_HOME"],
})
afterEach(cleanup)

/** WHAT TURNS THIS RED: the shop's list of offered options not reaching the page or its description, so a switched-off carrier is still named there. */
describe("the Fizetés page with Foxpost and the GLS point switched off", () => {
  it.each([
    ["both classes answer", false],
    ["only the heavy class answers", true],
  ])("%s: neither the page nor its description names them", async (_n, fel) => {
    bolt.valasz.mockImplementation(async (osztaly: string) =>
      osztaly === "HEAVY"
        ? valasz([{ role: "GLS_HEAVY", amount_huf: 4500, free_from_huf: null }])
        : fel
          ? null
          : valasz([
              { role: "GLS_NORMAL", amount_huf: 3500, free_from_huf: 50000 },
            ]),
    )
    const params = Promise.resolve({ countryCode: "hu" })
    const { container } = render(await FizetesOldal())
    expect(container.textContent).toContain(
      "A csomag átvételekor fizeted: a GLS futárnál bankkártyával vagy készpénzzel.",
    )
    expect(container.textContent).not.toMatch(/csomagpont/)
    expect(
      screen
        .getAllByTestId("atveteli-mod")
        .map((li) => li.querySelector("p")?.textContent),
    ).toContain("GLS házhozszállítás")
    if (!fel) expect(container.textContent).not.toMatch(/Foxpost/)
    const meta = await generateMetadata({ params })
    expect(meta.description).toContain("utánvét futárnál, és")
    expect(meta.openGraph?.description).toBe(meta.description)
  })
})
