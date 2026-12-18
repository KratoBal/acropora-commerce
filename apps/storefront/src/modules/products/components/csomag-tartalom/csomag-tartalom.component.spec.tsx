import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))

const listProducts = vi.fn()
vi.mock("@lib/data/products", () => ({
  listProducts: (...args: unknown[]) => listProducts(...args),
}))

import CsomagTartalom from "./index"
import CsomagLista from "./csomag-lista"

afterEach(cleanup)
beforeEach(() => {
  listProducts.mockReset()
})

const csomag = (metadata: Record<string, unknown> | null) =>
  ({ id: "prod_csomag", metadata }) as never

const valasz = (
  products: Array<{ id: string; handle: string; title: string }>,
) => Promise.resolve({ response: { products, count: products.length } })

/**
 * A CSOMAG-TERMEK TARTALMA A TERMEKLAPON (K4, b89be7de). MI PIROSIT: ha a doboz nem a UNAS sorrendjeben mutatja az osszetevoket; ha egy
 * megtalalhatatlan osszetevo helyen ures sor marad; ha egy nem csomag-termek lekerdez valamit; ha a nev nem az osszetevo SAJAT cime
 * (a kirakat a rekordjat hozza el); ha a hivatkozas nem a termeklapra visz; ha egy osszetevo sem talalhato, es a doboz mégis kirajzolodik.
 */
describe("a csomag-termék tartalma a termékoldalon", () => {
  it("a UNAS sorrendjében mutatja, darabszámmal és a terméklapra mutató hivatkozással", async () => {
    // a bolt MÁS sorrendben adja vissza, mint ahogy kértük
    listProducts.mockReturnValue(
      valasz([
        { id: "prod_A", handle: "szin-a", title: "Szín A 250 ml" },
        { id: "prod_B", handle: "szin-b", title: "Szín B 250 ml" },
      ]),
    )
    render(
      await CsomagTartalom({
        product: csomag({ unas_package_components: "prod_B:2,prod_A:1" }),
        countryCode: "hu",
      }),
    )
    const sorok = screen.getAllByTestId("csomag-osszetevo")
    expect(sorok.map((s) => s.textContent)).toEqual([
      "2 × Szín B 250 ml",
      "1 × Szín A 250 ml",
    ])
    expect(
      screen.getByText("Szín B 250 ml").closest("a")?.getAttribute("href"),
    ).toBe("/hu/termek/szin-b")
    expect(
      screen.getByRole("heading", { name: "A csomag tartalma" }),
    ).toBeTruthy()
    expect(listProducts.mock.calls[0]![0].queryParams.id).toEqual([
      "prod_B",
      "prod_A",
    ])
  })

  it("a nem található összetevő kimarad, sor nem marad helyette", async () => {
    listProducts.mockReturnValue(
      valasz([{ id: "prod_A", handle: "szin-a", title: "Szín A 250 ml" }]),
    )
    render(
      await CsomagTartalom({
        product: csomag({ unas_package_components: "prod_X:3,prod_A:1" }),
        countryCode: "hu",
      }),
    )
    expect(screen.getAllByTestId("csomag-osszetevo")).toHaveLength(1)
  })

  it("ha egy összetevő sem található, nincs doboz", async () => {
    listProducts.mockReturnValue(valasz([]))
    const eredmeny = await CsomagTartalom({
      product: csomag({ unas_package_components: "prod_X:3" }),
      countryCode: "hu",
    })
    render(<>{eredmeny}</>)
    expect(screen.queryByTestId("csomag-tartalom")).toBeNull()
  })

  it("a nem csomag-termék nem kérdez semmit", async () => {
    const eredmeny = await CsomagTartalom({
      product: csomag({ unas_unit: "db" }),
      countryCode: "hu",
    })
    expect(eredmeny).toBeNull()
    expect(listProducts).not.toHaveBeenCalled()
  })

  it("ha az összetevők lekérdezése elbukik, a doboz marad el, nem a lap", async () => {
    const hiba = vi.spyOn(console, "error").mockImplementation(() => undefined)
    listProducts.mockImplementation(() =>
      Promise.reject(new Error("a bolt nem válaszol")),
    )
    const eredmeny = await CsomagTartalom({
      product: csomag({ unas_package_components: "prod_A:1" }),
      countryCode: "hu",
    })
    expect(eredmeny).toBeNull()
    expect(hiba).toHaveBeenCalledOnce()
    hiba.mockRestore()
  })

  it("a megjelenítő üres listára nem rajzol semmit", () => {
    render(<CsomagLista sorok={[]} cim="A csomag tartalma" />)
    expect(screen.queryByTestId("csomag-tartalom")).toBeNull()
  })
})
