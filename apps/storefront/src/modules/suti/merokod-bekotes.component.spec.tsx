import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/termek/proba",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn() }),
}))
const kosar = vi.hoisted(() => ({ addToCart: vi.fn() }))
vi.mock("@lib/data/cart", () => kosar)
vi.mock("@lib/data/kosar-foglalas", () => ({
  termekFoglalas: async () => null,
  kosarFoglalasai: async () => null,
}))
vi.mock("@lib/hooks/use-in-view", () => ({ useIntersection: () => true }))
vi.mock("@modules/products/components/product-actions/mobile-actions", () => ({
  default: () => null,
}))

import { MEROKOD_ESEMENY } from "@lib/util/merokod-esemenyek"
import KosarbaGomb from "@modules/categories/templates/commerce/kosarba-gomb"
import { MennyisegDoboz } from "@modules/products/components/vasarlas/dobozok"
import { VasarlasProvider } from "@modules/products/components/vasarlas/allapot"
import GyorsKosarGomb from "@modules/products/components/related-products/a2-gyors-kosar-gomb"
import ProductActions from "@modules/products/components/product-actions"

const hallgato = vi.fn()
beforeEach(() => {
  hallgato.mockReset()
  kosar.addToCart.mockReset()
  window.addEventListener(MEROKOD_ESEMENY, hallgato)
})
afterEach(() => {
  window.removeEventListener(MEROKOD_ESEMENY, hallgato)
  cleanup()
})
const esemenyek = () =>
  hallgato.mock.calls.map((h) => (h[0] as CustomEvent).detail)

const TERMEK = {
  id: "prod_1",
  title: "Aquaforest Reef Salt",
  handle: "aquaforest-reef-salt",
  metadata: null,
  collection: { id: "col_1", handle: "aquaforest", title: "Aquaforest" },
  categories: [{ id: "c1", name: "Tengeri só", parent_category_id: null }],
  options: [{ id: "opt_1", title: "Kivitel" }],
  variants: [
    {
      id: "variant_1",
      sku: "RS-4000",
      title: "Alap",
      options: [{ id: "ov_1", option_id: "opt_1", value: "Alap" }],
      manage_inventory: true,
      allow_backorder: false,
      inventory_quantity: 9,
      calculated_price: {
        calculated_amount: 8990,
        original_amount: 8990,
        currency_code: "huf",
        calculated_price: { price_list_type: null },
      },
    },
  ],
} as never

const VART = {
  nev: "add_to_cart",
  value: 8990,
  tetelek: [
    {
      id: "RS-4000",
      name: "Aquaforest Reef Salt",
      price: 8990,
      quantity: 1,
      category: "Tengeri só",
      brand: "Aquaforest",
    },
  ],
}

/**
 * AZ add_to_cart ESEMENY MIND A NEGY KOSARBA-TETELI UTON (dc8cabd2 folytatasa, acrobot 71656). MI PIROSIT: ha egy sikeres tetel nem jelezne esemenyt (a mero nem latna a kosarba tetelt), vagy a SIKERTELEN
 * (elutasitott: rendelesi maximum, foglalas) is jelezne (a mero olyat latna, ami nem tortent meg); ha az esemeny nem a bolt adataibol (cikkszam, ar, mennyiseg, kategoria, marka) epulne; ha valamelyik ut
 * (termeklap-doboz, regi termeklap, kategoria-kartya, A v2 kartya) kimaradna.
 */
describe("add_to_cart: the vásárlási doboz (the page's button)", () => {
  const lap = () =>
    render(
      <VasarlasProvider product={TERMEK}>
        <MennyisegDoboz />
      </VasarlasProvider>,
    )

  it("a successful add says one event built from the shop's data", async () => {
    kosar.addToCart.mockResolvedValue({ ok: true })
    lap()
    fireEvent.click(screen.getByTestId("add-product-button"))
    await waitFor(() => expect(esemenyek()).toHaveLength(1))
    expect(esemenyek()[0]).toEqual(VART)
  })

  it("a refused add says nothing", async () => {
    kosar.addToCart.mockResolvedValue({ ok: false, uzenet: "Tele a kosár." })
    lap()
    fireEvent.click(screen.getByTestId("add-product-button"))
    await screen.findByTestId("kosar-visszajelzes")
    expect(esemenyek()).toEqual([])
  })
})

describe("add_to_cart: the old product page's buttons", () => {
  const regio = { id: "reg_1", currency_code: "huf" } as never

  it("a successful add says the event; a refused one does not", async () => {
    kosar.addToCart.mockResolvedValueOnce({ ok: true })
    const { unmount } = render(
      <ProductActions product={TERMEK} region={regio} />,
    )
    fireEvent.click(screen.getByTestId("add-product-button"))
    await waitFor(() => expect(esemenyek()).toHaveLength(1))
    expect(esemenyek()[0]).toEqual(VART)
    unmount()
    hallgato.mockReset()
    kosar.addToCart.mockResolvedValueOnce({ ok: false, uzenet: "nem" })
    render(<ProductActions product={TERMEK} region={regio} />)
    fireEvent.click(screen.getByTestId("add-product-button"))
    await waitFor(() => expect(kosar.addToCart).toHaveBeenCalledTimes(2))
    expect(esemenyek()).toEqual([])
  })
})

describe("add_to_cart: the cards' buttons", () => {
  it("the A v2 card's button says the event given to it after a successful add only", async () => {
    kosar.addToCart.mockResolvedValueOnce({ ok: true })
    render(
      <GyorsKosarGomb
        variantId="variant_1"
        countryCode="hu"
        rendelesiMaximum={null}
        felirat="Kosárba"
        kesz="Kosárban"
        hibaSzoveg="Hiba"
        esemeny={VART as never}
      />,
    )
    fireEvent.click(screen.getByTestId("a2-kosarba"))
    await waitFor(() => expect(esemenyek()).toHaveLength(1))
    expect(esemenyek()[0]).toEqual(VART)
    kosar.addToCart.mockResolvedValueOnce({ ok: false, uzenet: "nem" })
    fireEvent.click(screen.getByTestId("a2-kosarba"))
    await screen.findByRole("alert")
    expect(esemenyek()).toHaveLength(1)
  })

  it("the category card's button likewise", async () => {
    kosar.addToCart.mockResolvedValueOnce({ ok: true })
    render(
      <KosarbaGomb
        variantId="variant_1"
        quantity={1}
        termekNev="Aquaforest Reef Salt"
        esemeny={VART as never}
      />,
    )
    fireEvent.click(screen.getByRole("button"))
    await waitFor(() => expect(esemenyek()).toHaveLength(1))
    kosar.addToCart.mockResolvedValueOnce({ ok: false, uzenet: "nem" })
    fireEvent.click(screen.getByRole("button"))
    await waitFor(() => expect(kosar.addToCart).toHaveBeenCalledTimes(2))
    expect(esemenyek()).toHaveLength(1)
  })
})
