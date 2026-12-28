import { HttpTypes } from "@medusajs/types"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const push = vi.fn()
const mentsSzallitasiTelefont = vi.fn()

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("step=delivery"),
}))
vi.mock("@lib/data/cart", () => ({
  setShippingMethod: vi.fn(async () => ({ ok: true })),
  mentsSzallitasiTelefont: (...args: unknown[]) =>
    mentsSzallitasiTelefont(...args),
}))
vi.mock("@lib/data/fulfillment", () => ({
  calculatePriceForShippingOption: vi.fn(async () => null),
}))
vi.mock("@lib/data/csomagpont", () => ({
  searchFoxpostPickupPoints: vi.fn(),
  searchGlsPickupPoints: vi.fn(),
  searchMplPickupPoints: vi.fn(),
}))

import { kosarTetelUjjlenyomat } from "@lib/util/kosar-tetelek"
import {
  mentMegerositest,
  torolMegerositesMemoriat,
} from "@lib/util/szallitas-megerosites"

import Shipping from "./index"

beforeEach(() => {
  push.mockReset()
  mentsSzallitasiTelefont.mockReset().mockResolvedValue({ ok: true })
  window.sessionStorage.clear()
  torolMegerositesMemoriat()
})
afterEach(cleanup)

const mod = (id: string, type: string) =>
  ({
    id,
    name: id,
    price_type: "flat",
    amount: 1150,
    insufficient_inventory: false,
    service_zone: { fulfillment_set: { type } },
  }) as unknown as HttpTypes.StoreCartShippingOption

const OPCIOK = [mod("so-haz", "shipping"), mod("so-bolt", "pickup")]
const TETELEK = [{ id: "li_a", quantity: 1 }]

/** A kosar, amelyben a mod mar all es ebben a bongeszoben megerositett: ugy, ahogy a fizetesi oldalrol visszakuldott vevo latja. */
const lap = async (opcio: string, telefon?: string) => {
  mentMegerositest(
    window.sessionStorage,
    "cart_1",
    opcio,
    kosarTetelUjjlenyomat(TETELEK as never),
  )
  render(
    <Shipping
      cart={
        {
          id: "cart_1",
          email: "proba@example.com",
          shipping_address: { id: "a1", country_code: "hu", phone: telefon },
          billing_address: { id: "a2", country_code: "hu" },
          shipping_methods: [
            { id: "sm_1", shipping_option_id: opcio, amount: 1150, data: {} },
          ],
          items: TETELEK,
          currency_code: "huf",
        } as unknown as HttpTypes.StoreCart
      }
      availableShippingMethods={OPCIOK}
    />,
  )
  await act(async () => undefined)
}

const gomb = () =>
  screen.getByTestId("submit-delivery-option-button") as HTMLButtonElement
const mezo = () =>
  screen.queryByTestId("delivery-phone-input") as HTMLInputElement | null

/**
 * MI PIROSIT: ha futaros mod mellett szam nelkul tovabb lehetne menni; ha a "-" vagy ket szamjegy atmenne; ha nem mondana meg, miert all a gomb; ha a bevitt szam
 * nem mentodne a tovabblepes elott, vagy mentesi hiba mellett is tovabb menne; ha a bolti atvetel vagy a mar megadott szam mellett is kerne.
 */
describe("a telefonszam a Szallitas lepesen", () => {
  it("courier without a number: the field and the reason are there, and only a real number opens the way", async () => {
    await lap("so-haz")
    expect(mezo()).toBeTruthy()
    expect(gomb().disabled).toBe(true)
    expect(screen.getByTestId("shipping-telefon-uzenet").textContent).toContain(
      "add meg a telefonszámodat",
    )
    for (const rossz of ["-", "12"]) {
      fireEvent.change(mezo()!, { target: { value: rossz } })
      expect(gomb().disabled).toBe(true)
      expect(screen.getByTestId("telefon-bekeres").textContent).toContain(
        "nem tűnik telefonszámnak",
      )
    }
    fireEvent.change(mezo()!, { target: { value: "+36 20 123 4567" } })
    expect(gomb().disabled).toBe(false)
    fireEvent.click(gomb())
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/hu/checkout?step=payment", {
        scroll: false,
      }),
    )
    expect(mentsSzallitasiTelefont).toHaveBeenCalledWith(
      "cart_1",
      "+36 20 123 4567",
    )
  })

  it("a number that cannot be saved keeps the buyer on the step with the sentence", async () => {
    mentsSzallitasiTelefont.mockResolvedValue({
      ok: false,
      uzenet: "x",
      kod: "checkoutShipping.errorPhoneSave",
    })
    await lap("so-haz", "-")
    expect(mezo()!.value).toBe("-")
    fireEvent.change(mezo()!, { target: { value: "06201234567" } })
    fireEvent.click(gomb())
    await waitFor(() =>
      expect(document.body.textContent).toContain(
        "A telefonszámot most nem sikerült elmenteni.",
      ),
    )
    expect(push).not.toHaveBeenCalled()
  })

  it("asks nothing when the cart has a number, or the order is collected in the store", async () => {
    await lap("so-haz", "+36201234567")
    expect(mezo()).toBeNull()
    expect(gomb().disabled).toBe(false)
    cleanup()
    await lap("so-bolt")
    expect(mezo()).toBeNull()
    expect(gomb().disabled).toBe(false)
  })
})
