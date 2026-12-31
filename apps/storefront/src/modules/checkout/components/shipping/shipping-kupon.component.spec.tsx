import { HttpTypes } from "@medusajs/types"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { fireEvent } from "@testing-library/dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const setShippingMethod = vi.fn()
const applyPromotions = vi.fn()

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("step=delivery"),
}))

vi.mock("@lib/data/cart", () => ({
  setShippingMethod: (...args: unknown[]) => setShippingMethod(...args),
  applyPromotions: (...args: unknown[]) => applyPromotions(...args),
}))

vi.mock("@lib/data/fulfillment", () => ({
  calculatePriceForShippingOption: vi.fn(async () => null),
}))

import Shipping from "./index"

afterEach(cleanup)
beforeEach(() => {
  setShippingMethod.mockReset()
  applyPromotions.mockReset()
  window.sessionStorage.clear()
})

/**
 * A MEGJEGYZETT KUPON ÚJRAALKALMAZÁSA A SZÁLLÍTÁSI MÓD UTÁN (card 2cc0fb18, 4/4; barracuda 71282). A Medusa a szállítási módra
 * nem szóló kupont módváltáskor csendben leveszi, és a váltás a leesett kódot nem hozza vissza (mérve a teszt boltban
 * 2026-12-12). MI PIROSÍT: a módváltás után a megjegyzett kód nem kerül újra a kosárra; a kosáron lévő kód elvész az újraküldésből;
 * a szerver által elutasított (eldobott) kódról nincs mondat; megjegyzett kód nélkül mégis hív (felesleges kör); a sikertelen
 * módbeállítás után is újrapróbál. NEM MÉRI a csomagpontos módok ágát (`handlePont`): ott ugyanaz a hívás áll, de külön teszt nincs rá.
 */
function mod(id: string, nev: string) {
  return {
    id,
    name: nev,
    price_type: "flat",
    amount: 1990,
    insufficient_inventory: false,
    service_zone: { fulfillment_set: { type: "shipping" } },
  } as unknown as HttpTypes.StoreCartShippingOption
}

const kosar = (promotions: Array<{ code: string }> = []) =>
  ({
    id: "cart-1",
    email: "proba@example.com",
    shipping_address: { id: "addr-1", country_code: "hu" },
    billing_address: { id: "addr-2", country_code: "hu" },
    shipping_methods: [],
    promotions,
    currency_code: "huf",
  }) as unknown as HttpTypes.StoreCart

const rajzol = (promotions: Array<{ code: string }> = []) =>
  render(
    <Shipping
      cart={kosar(promotions)}
      availableShippingMethods={[
        mod("so-1", "Futár"),
        mod("so-2", "Másik futár"),
      ]}
    />,
  )

const emlekez = (kodok: string[]) =>
  window.sessionStorage.setItem(
    "acr-kupon-kodok",
    JSON.stringify({ kosar: "cart-1", kodok }),
  )

describe("a megjegyzett kupon a szállítási mód után", () => {
  it("a megjegyzett kódot újra alkalmazza, és ha a kosáron marad, nem szól semmit", async () => {
    emlekez(["TESZT-FOX"])
    setShippingMethod.mockResolvedValue({ ok: true })
    applyPromotions.mockResolvedValue({ ok: true, elfogadva: ["TESZT-FOX"] })
    rajzol()
    fireEvent.click(screen.getAllByTestId("delivery-option-radio")[0])
    await waitFor(() => expect(applyPromotions).toHaveBeenCalledTimes(1))
    expect(applyPromotions).toHaveBeenCalledWith(["TESZT-FOX"])
    expect(screen.queryByTestId("shipping-coupon-note")).toBeNull()
  })

  it("ha a szerver eldobja, egy mondatban megmondja, hogy erre a módra nem érvényes", async () => {
    emlekez(["TESZT-FOX"])
    setShippingMethod.mockResolvedValue({ ok: true })
    applyPromotions.mockResolvedValue({ ok: true, elfogadva: [] })
    rajzol()
    fireEvent.click(screen.getAllByTestId("delivery-option-radio")[0])
    expect(
      (await screen.findByTestId("shipping-coupon-note")).textContent,
    ).toBe("A kupon erre a szállítási módra nem érvényes.")
    expect(applyPromotions).toHaveBeenCalledTimes(1)
  })

  it("ha az újraküldés nem történt meg, az okát kiírja: a kedvezmény nem marad ki szó nélkül", async () => {
    for (const [kod, mondat] of [
      [
        "cartPage.discountTooMany",
        "Túl sok próbálkozás. Próbáld újra néhány perc múlva.",
      ],
      [
        "cartPage.discountUnavailable",
        "A kedvezménykódot most nem tudjuk ellenőrizni. Próbáld meg újra.",
      ],
    ]) {
      emlekez(["TESZT-FOX"])
      setShippingMethod.mockResolvedValue({ ok: true })
      applyPromotions.mockResolvedValue({ ok: false, kod })
      rajzol()
      fireEvent.click(screen.getAllByTestId("delivery-option-radio")[0])
      expect(
        (await screen.findByTestId("shipping-coupon-note")).textContent,
      ).toBe(mondat)
      cleanup()
    }
  })

  it("a kosáron lévő másik kódot is újraküldi, kétszer egyiket sem", async () => {
    emlekez(["TESZT-FOX", "tavasz"])
    setShippingMethod.mockResolvedValue({ ok: true })
    applyPromotions.mockResolvedValue({
      ok: true,
      elfogadva: ["TAVASZ", "TESZT-FOX"],
    })
    rajzol([{ code: "TAVASZ" }])
    fireEvent.click(screen.getAllByTestId("delivery-option-radio")[0])
    await waitFor(() => expect(applyPromotions).toHaveBeenCalledTimes(1))
    expect(applyPromotions).toHaveBeenCalledWith(["TAVASZ", "TESZT-FOX"])
  })

  it("megjegyzett kód nélkül nem hív felesleges kört", async () => {
    setShippingMethod.mockResolvedValue({ ok: true })
    rajzol()
    fireEvent.click(screen.getAllByTestId("delivery-option-radio")[0])
    await waitFor(() => expect(setShippingMethod).toHaveBeenCalled())
    expect(applyPromotions).not.toHaveBeenCalled()
  })

  it("a sikertelen módbeállítás után nem alkalmaz újra", async () => {
    emlekez(["TESZT-FOX"])
    setShippingMethod.mockResolvedValue({ ok: false, uzenet: "nem" })
    rajzol()
    fireEvent.click(screen.getAllByTestId("delivery-option-radio")[0])
    await waitFor(() => expect(setShippingMethod).toHaveBeenCalled())
    expect(applyPromotions).not.toHaveBeenCalled()
  })

  it("egy másik kosár megjegyzett kódja nem megy át", async () => {
    window.sessionStorage.setItem(
      "acr-kupon-kodok",
      JSON.stringify({ kosar: "cart-regi", kodok: ["TESZT-FOX"] }),
    )
    setShippingMethod.mockResolvedValue({ ok: true })
    rajzol()
    fireEvent.click(screen.getAllByTestId("delivery-option-radio")[0])
    await waitFor(() => expect(setShippingMethod).toHaveBeenCalled())
    expect(applyPromotions).not.toHaveBeenCalled()
  })
})
