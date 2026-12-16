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

const setShippingMethod = vi.fn()
const replace = vi.fn()
let lepes = "step=delivery"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ push: vi.fn(), replace }),
  useSearchParams: () => new URLSearchParams(lepes),
}))
vi.mock("@lib/data/cart", () => ({
  setShippingMethod: (...args: unknown[]) => setShippingMethod(...args),
}))
vi.mock("@lib/data/fulfillment", () => ({
  calculatePriceForShippingOption: vi.fn(async () => null),
}))

import {
  megerositettMod,
  mentMegerositest,
  torolMegerositesMemoriat,
} from "@lib/util/szallitas-megerosites"

import Shipping from "./index"

beforeEach(() => {
  setShippingMethod.mockReset().mockResolvedValue({ ok: true })
  replace.mockReset()
  window.sessionStorage.clear()
  torolMegerositesMemoriat()
  lepes = "step=delivery"
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const mod = (id: string, nev: string) =>
  ({
    id,
    name: nev,
    price_type: "flat",
    amount: 0,
    insufficient_inventory: false,
    service_zone: { fulfillment_set: { type: "shipping" } },
  }) as unknown as HttpTypes.StoreCartShippingOption

const kosar = (opcio: string | null) =>
  ({
    id: "cart_1",
    email: "proba@example.com",
    shipping_address: { id: "a1", country_code: "hu" },
    billing_address: { id: "a2", country_code: "hu" },
    shipping_methods: opcio
      ? [
          {
            id: "sm_1",
            shipping_option_id: opcio,
            name: "GLS házhoz",
            amount: 0,
          },
        ]
      : [],
    currency_code: "huf",
  }) as unknown as HttpTypes.StoreCart

const rajzol = (opcio: string | null) =>
  render(
    <Shipping
      cart={kosar(opcio)}
      availableShippingMethods={[
        mod("so_gls", "GLS házhoz"),
        mod("so_masik", "Másik futár"),
      ]}
    />,
  )

const gomb = () =>
  screen.getByTestId("submit-delivery-option-button") as HTMLButtonElement
const kijelolt = () =>
  screen
    .getAllByTestId("delivery-option-radio")
    .filter(
      (r) =>
        r.getAttribute("aria-checked") === "true" ||
        r.hasAttribute("data-checked"),
    )

/**
 * A SZALLITASI MOD CSAK AKKOR VALASZTOTT, HA A VEVO KIVALASZTOTTA (Balazs 2026-12-16 19:25, acrobot 75523/75530: egy szallitasi mod elore ki volt jelolve, amit nem o valasztott, es a "Tovabb" atvitte). MI PIROSIT: ha a
 * kosarban allo, de nem megerositett mod kijelolve jelenik meg; ha a "Tovabb" egy megerositetlen mod mellett enged; ha a hiany nincs kiirva a gomb mellett; ha a fizetesi lepes megerositetlen modnal nem ugrik vissza a
 * szallitasira; ha egy MEGERositett mod mellett is visszaugrik (a vevo valasztott, nem szabad zaklatni); ha a vevo valasztasa nem erositodik meg (a kovetkezo lepes ujra kerdezne).
 */
describe("a kosárban álló, de meg nem erősített szállítási mód", () => {
  it("is not shown as chosen: nothing is selected, the button holds, and the lack is written beside it", async () => {
    rajzol("so_gls")
    await act(async () => undefined)
    expect(kijelolt()).toHaveLength(0)
    expect(gomb().disabled).toBe(true)
    expect(screen.getByTestId("shipping-valassz-uzenet").textContent).toBe(
      "A továbblépéshez válassz szállítási módot.",
    )
    // the closed-step summary does not show it either
    cleanup()
    lepes = "step=address"
    rajzol("so_gls")
    await act(async () => undefined)
    expect(screen.queryByTestId("delivery-summary-mode")).toBeNull()
  })

  it("the payment step steps back to the delivery step", async () => {
    lepes = "step=payment"
    rajzol("so_gls")
    await act(async () => undefined)
    expect(replace).toHaveBeenCalledWith("/hu/checkout?step=delivery", {
      scroll: false,
    })
  })

  it("a CONFIRMED method is selected, the button is open, nothing steps back", async () => {
    mentMegerositest(window.sessionStorage, "cart_1", "so_gls")
    rajzol("so_gls")
    await waitFor(() => expect(gomb().disabled).toBe(false))
    expect(kijelolt()).toHaveLength(1)
    expect(screen.queryByTestId("shipping-valassz-uzenet")).toBeNull()
    cleanup()
    lepes = "step=payment"
    rajzol("so_gls")
    await act(async () => undefined)
    expect(replace).not.toHaveBeenCalled()
  })

  it("a confirmation of ANOTHER method or another cart does not count", async () => {
    mentMegerositest(window.sessionStorage, "cart_1", "so_masik")
    rajzol("so_gls")
    await act(async () => undefined)
    expect(gomb().disabled).toBe(true)
    cleanup()
    window.sessionStorage.clear()
    mentMegerositest(window.sessionStorage, "cart_2", "so_gls")
    rajzol("so_gls")
    await act(async () => undefined)
    expect(gomb().disabled).toBe(true)
  })

  it("the visitor's own choice is confirmed (the next step does not ask again), even the same method the cart already held", async () => {
    rajzol("so_gls")
    await act(async () => undefined)
    const radiok = screen.getAllByTestId("delivery-option-radio")
    fireEvent.click(radiok[0]!)
    await waitFor(() => expect(setShippingMethod).toHaveBeenCalled())
    await waitFor(() =>
      expect(megerositettMod(window.sessionStorage, "cart_1", "so_gls")).toBe(
        "so_gls",
      ),
    )
  })

  it("a failed choice is NOT confirmed", async () => {
    setShippingMethod.mockResolvedValue({ ok: false, uzenet: "hiba" })
    rajzol(null)
    await act(async () => undefined)
    fireEvent.click(screen.getAllByTestId("delivery-option-radio")[0]!)
    await waitFor(() => expect(setShippingMethod).toHaveBeenCalled())
    await act(async () => undefined)
    expect(
      window.sessionStorage.getItem("acropora.szallitas.megerosites"),
    ).toBeNull()
  })

  /*
    A TILTOTT BONGESZO-TAROLO (barracuda 75553): ha a `sessionStorage` dob, a megerosites a memoria-tartalekra esik. MI PIROSIT: ha a vevo valasztasa utan a fizetesi lepes visszadobna a szallitasira (a vasarlas
    nem lehetseges); ha a Tovabb tiltva maradna a valasztas utan. A tartalek nelkul ez a teszt PIROS.
  */
  it("with a browser that forbids site data, the visitor's choice still holds: the payment step does not bounce back, the button opens", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("tiltott")
    })
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("tiltott")
    })
    const { rerender } = rajzol(null)
    await act(async () => undefined)
    fireEvent.click(screen.getAllByTestId("delivery-option-radio")[0]!)
    await waitFor(() => expect(setShippingMethod).toHaveBeenCalled())
    // the cart now holds the method, the visitor goes on to the payment step
    lepes = "step=payment"
    rerender(
      <Shipping
        cart={kosar("so_gls")}
        availableShippingMethods={[
          mod("so_gls", "GLS házhoz"),
          mod("so_masik", "Másik futár"),
        ]}
      />,
    )
    await act(async () => undefined)
    expect(replace).not.toHaveBeenCalled()
    cleanup()
    lepes = "step=delivery"
    rajzol("so_gls")
    await waitFor(() => expect(gomb().disabled).toBe(false))
  })
})
