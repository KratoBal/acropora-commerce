import { HttpTypes } from "@medusajs/types"
import { act, cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const setShippingMethod = vi.fn()
let lepes = "step=delivery"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(lepes),
}))
vi.mock("@lib/data/cart", () => ({
  setShippingMethod: (...args: unknown[]) => setShippingMethod(...args),
}))
vi.mock("@lib/data/fulfillment", () => ({
  calculatePriceForShippingOption: vi.fn(async () => null),
}))

import { SZALLITAS_ELOVAL_KULCS } from "@lib/util/szallitas-eloval"
import { megerositettKosar } from "@lib/util/szallitas-megerosites-teszt"

import Shipping from "./index"

beforeEach(() => {
  setShippingMethod.mockReset().mockResolvedValue({ ok: true })
  window.sessionStorage.clear()
  lepes = "step=delivery"
})
afterEach(cleanup)

const mod = (id: string, nev: string, tipus = "shipping") =>
  ({
    id,
    name: nev,
    price_type: "flat",
    amount: 1990,
    insufficient_inventory: false,
    service_zone: { fulfillment_set: { type: tipus } },
  }) as unknown as HttpTypes.StoreCartShippingOption

const kosar = (shipping_methods: unknown[] = []) =>
  ({
    id: "cart_1",
    email: "proba@example.com",
    shipping_address: { id: "addr-1", country_code: "hu" },
    billing_address: { id: "addr-2", country_code: "hu" },
    shipping_methods,
    currency_code: "huf",
  }) as unknown as HttpTypes.StoreCart

const rajzol = (cart = kosar()) =>
  render(
    <Shipping
      cart={cart}
      availableShippingMethods={[
        mod("so_haz", "Futár"),
        mod("so_bolt", "Bolt", "pickup"),
      ]}
    />,
  )

const elovalaszt = (opcio: string, kosarId = "cart_1") =>
  window.sessionStorage.setItem(
    SZALLITAS_ELOVAL_KULCS,
    JSON.stringify({ kosar: kosarId, opcio, tetelek: "" }),
  )

/**
 * A KOSAR LAPON ELOVALASZTOTT SZALLITASI MOD A PENZTARBAN (A v2, acrobot 73256 "(A)"): a lepes megnyilasakor, ha a kosaron meg nincs mod, az elovalasztott lep elore a szokasos kezelovel, es az elovalasztast egyszer hasznaljuk fel. MI PIROSIT:
 * ha az elovalasztott mod nem lep elore; ha egy MASIK kosar elovalasztasa ervenyesul; ha a mar beallitott modot felulirja; ha a zart lepesnel (nem delivery) ir a kosarba; ha ismeretlen opciora ir; ha az elovalasztas nem torlodik (minden
 * megnyitaskor ujra irna).
 */
describe("a kosar lapon elovalasztott szallitasi mod a penztarban", () => {
  it("sets the preselected shipping option once, and the preselection is spent", async () => {
    elovalaszt("so_haz")
    rajzol()
    await waitFor(() =>
      expect(setShippingMethod).toHaveBeenCalledWith(
        expect.objectContaining({
          cartId: "cart_1",
          shippingMethodId: "so_haz",
        }),
      ),
    )
    expect(window.sessionStorage.getItem(SZALLITAS_ELOVAL_KULCS)).toBeNull()
    expect(setShippingMethod).toHaveBeenCalledTimes(1)
  })

  it("the pickup option is set the same way", async () => {
    elovalaszt("so_bolt")
    rajzol()
    await waitFor(() =>
      expect(setShippingMethod).toHaveBeenCalledWith(
        expect.objectContaining({ shippingMethodId: "so_bolt" }),
      ),
    )
  })

  it("another cart's preselection is not applied", async () => {
    elovalaszt("so_haz", "cart_masik")
    rajzol()
    await act(async () => undefined)
    expect(setShippingMethod).not.toHaveBeenCalled()
  })

  it("an option the shop no longer offers is dropped, nothing is written", async () => {
    elovalaszt("so_torolt")
    rajzol()
    await act(async () => undefined)
    expect(setShippingMethod).not.toHaveBeenCalled()
    expect(window.sessionStorage.getItem(SZALLITAS_ELOVAL_KULCS)).toBeNull()
  })

  it("a cart whose shipping method the visitor CONFIRMED is not overwritten by a cart-page preselection", async () => {
    elovalaszt("so_haz")
    rajzol(
      megerositettKosar(kosar([{ id: "sm_1", shipping_option_id: "so_bolt" }])),
    )
    await act(async () => undefined)
    expect(setShippingMethod).not.toHaveBeenCalled()
  })

  // acrobot 75523/75530: a kosarban allo, de MEG NEM megerositett mod nem valasztas; a vevo kosar lapi, kifejezett valasztasa az
  it("an UNCONFIRMED method in the cart is replaced by the visitor's explicit cart-page choice", async () => {
    elovalaszt("so_haz")
    rajzol(kosar([{ id: "sm_1", shipping_option_id: "so_bolt" }]))
    await waitFor(() =>
      expect(setShippingMethod).toHaveBeenCalledWith(
        expect.objectContaining({ shippingMethodId: "so_haz" }),
      ),
    )
  })

  it("a closed step writes nothing", async () => {
    lepes = "step=address"
    elovalaszt("so_haz")
    rajzol()
    await act(async () => undefined)
    expect(setShippingMethod).not.toHaveBeenCalled()
  })

  it("the offer has not arrived yet: the preselection is KEPT, and used when it does (barracuda 73287)", async () => {
    elovalaszt("so_haz")
    const { rerender } = render(
      <Shipping cart={kosar()} availableShippingMethods={undefined as never} />,
    )
    await act(async () => undefined)
    expect(setShippingMethod).not.toHaveBeenCalled()
    expect(window.sessionStorage.getItem(SZALLITAS_ELOVAL_KULCS)).not.toBeNull()
    // a kinalat megerkezik, es a lepes ujranyilik
    lepes = "step=address"
    rerender(
      <Shipping cart={kosar()} availableShippingMethods={undefined as never} />,
    )
    lepes = "step=delivery"
    rerender(
      <Shipping
        cart={kosar()}
        availableShippingMethods={[mod("so_haz", "Futár")]}
      />,
    )
    await waitFor(() => expect(setShippingMethod).toHaveBeenCalledTimes(1))
  })

  it("the offer arriving while the step is already open applies the preselection (no reopen needed, barracuda 73303)", async () => {
    elovalaszt("so_haz")
    const { rerender } = render(
      <Shipping cart={kosar()} availableShippingMethods={undefined as never} />,
    )
    await act(async () => undefined)
    expect(setShippingMethod).not.toHaveBeenCalled()
    rerender(
      <Shipping
        cart={kosar()}
        availableShippingMethods={[mod("so_haz", "Futár")]}
      />,
    )
    await waitFor(() => expect(setShippingMethod).toHaveBeenCalledTimes(1))
  })

  it("without a preselection nothing happens", async () => {
    rajzol()
    await act(async () => undefined)
    expect(
      screen.getAllByTestId("delivery-option-radio").length,
    ).toBeGreaterThan(0)
    expect(setShippingMethod).not.toHaveBeenCalled()
  })
})
