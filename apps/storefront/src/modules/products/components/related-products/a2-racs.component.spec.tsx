import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))
const data = vi.hoisted(() => ({ listProducts: vi.fn() }))
vi.mock("@lib/data/products", () => data)
vi.mock("@lib/data/cart", () => ({ addToCart: vi.fn() }))
vi.mock("@lib/i18n/vevoi-forditas", async () => {
  const { translator } = await import("@lib/i18n/dictionary")
  return { vevoiForditas: async (l: "hu" | "en") => translator(l) }
})
vi.mock("@modules/layout/components/kosar-allapot/kosar-esemeny", () => ({
  kosarValtozott: vi.fn(),
}))
vi.mock("@lib/data/regions", () => ({
  getRegion: vi.fn(async () => ({ id: "reg_1" })),
}))
vi.mock("@modules/products/components/product-preview/price", () => ({
  default: ({ price }: { price: { calculated_price: string } }) => (
    <span>{price.calculated_price}</span>
  ),
}))

import RelatedProducts from "./index"

const termek = (id: string) => ({
  id,
  handle: `h-${id}`,
  title: `T ${id}`,
  thumbnail: null,
  metadata: null,
  variants: [
    {
      id: `v-${id}`,
      manage_inventory: false,
      calculated_price: {
        calculated_amount: 1000,
        original_amount: 1000,
        currency_code: "huf",
        calculated_price: { price_list_type: "default" },
      },
    },
  ],
})
const valasz = (ids: string[]) => ({
  response: { products: ids.map(termek), count: ids.length },
  nextPage: null,
})
const sajat = {
  id: "own",
  title: "Saját",
  metadata: { unas_similar_ids: "a,b" },
} as never

beforeEach(() => {
  data.listProducts.mockReset()
})
afterEach(cleanup)

/**
 * A KAPCSOLODO SOROK A V2 ARCULATA (termekoldal 2. kor). MI PIROSIT: ha az `a2` valtozat nem az A kartyakat rajzolna; ha a regi `1b` vagy az alapertelmezett alak elvesztene a sajat racsat (a regi
 * utak valtozatlanok); ha az A racs minden elemen nem hozna a gombot ("Kosarba" vagy "Megnezem").
 */
describe("RelatedProducts: az a2 valtozat", () => {
  it("draws the A cards, each with its button, and not the 1b cards", async () => {
    data.listProducts.mockResolvedValue(valasz(["a", "b"]))
    render(
      await RelatedProducts({
        product: sajat,
        countryCode: "hu",
        arculat: "a2",
        fejlecNelkul: true,
      }),
    )
    expect(screen.getByTestId("kapcsolat-racs-a2")).toBeTruthy()
    expect(screen.getAllByTestId("a2-kartya")).toHaveLength(2)
    expect(screen.getAllByTestId("a2-kosarba")).toHaveLength(2)
    expect(screen.queryByTestId("kapcsolat-kartya")).toBeNull()
  })

  it("the 1b variant keeps its own grid and cards", async () => {
    data.listProducts.mockResolvedValue(valasz(["a", "b"]))
    render(
      await RelatedProducts({
        product: sajat,
        countryCode: "hu",
        valtozat: "1b",
        fejlecNelkul: true,
      }),
    )
    expect(screen.getByTestId("kapcsolat-racs-1b")).toBeTruthy()
    expect(screen.getAllByTestId("kapcsolat-kartya")).toHaveLength(2)
    expect(screen.queryByTestId("a2-kartya")).toBeNull()
  })
})
