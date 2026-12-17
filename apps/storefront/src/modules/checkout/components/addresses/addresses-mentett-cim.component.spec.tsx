import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const setAddresses = vi.fn()
vi.mock("@lib/data/cart", () => ({
  setAddresses: (...args: unknown[]) => setAddresses(...args),
}))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("step=address"),
}))
vi.mock("@lib/data/ceg-adat", () => ({
  cegAdatKereses: vi.fn(async () => ({ status: "nincs" })),
}))

import {
  mentCimSzerkeszteset,
  olvasCimSzerkeszteset,
  torolCimSzerkesztesMemoriat,
} from "@lib/util/penztar-cim-elovalasztas"

import Addresses from "./index"

beforeEach(() => {
  window.sessionStorage.clear()
  torolCimSzerkesztesMemoriat()
  setAddresses.mockReset().mockResolvedValue(null)
})
afterEach(cleanup)

const mezo = (id: string) =>
  (screen.getByTestId(id) as HTMLInputElement | HTMLSelectElement).value

const REGIO = {
  id: "reg",
  countries: [{ iso_2: "hu", display_name: "Hungary" }],
}
/** A kosar, amit egy korabbi teszt a Medusa-n hagyott: mintanev, a mentett cimmel azonos utca. */
const REGI_KOSAR = {
  id: "cart-1",
  email: "balazs@example.com",
  region: REGIO,
  shipping_address: {
    first_name: "Jakab",
    last_name: "Gipsz",
    address_1: "Róna utca 1-3",
    postal_code: "1148",
    city: "Budapest",
    country_code: "hu",
    phone: "+36300000000",
  },
  billing_address: {
    first_name: "Jakab",
    last_name: "Gipsz",
    address_1: "Róna utca 1-3",
    postal_code: "1148",
    city: "Budapest",
    country_code: "hu",
  },
} as never
const VEVO = {
  id: "cus_1",
  email: "balazs@example.com",
  first_name: "Balázs",
  last_name: "Kratochwill",
  phone: "+36201234567",
  addresses: [
    {
      id: "addr_sz",
      first_name: "Balázs",
      last_name: "Kratochwill",
      address_1: "Róna utca 1-3",
      postal_code: "1148",
      city: "Budapest",
      country_code: "hu",
      phone: "+36201234567",
      is_default_shipping: true,
      is_default_billing: false,
    },
    {
      id: "addr_szaml",
      first_name: "",
      last_name: "",
      address_1: "Pesti Gábor utca 35",
      postal_code: "1106",
      city: "Budapest",
      country_code: "hu",
      is_default_shipping: false,
      is_default_billing: true,
    },
  ],
} as never

/**
 * A PENZTAR A MENTETT CIMMEL INDUL (Balazs 2026-12-17 "meg mindig gipsz jakab van", acrobot 75929: belepett vevonel a MENTETT alapertelmezett cim, szallitasi es szamlazasi kulon; a kosar regi cime csak akkor, ha a
 * vevo ebben a menetben szerkesztette; vendegnel a kosar cime). MI PIROSIT: ha a kosarban felejtett regi nev/cim elobb jar a mentett cimnel; ha a szamlazasi cim a szallitasit koveti, holott mas a mentett; ha a
 * vevo sajat, elkuldott cime (a lepesre visszalepve) elvesz; ha egy VENDEG mentett cimet kap; ha a cimlepes elkuldese nem jegyzi meg, hogy a vevo szerkesztett.
 */
describe("a pénztár cím-lépése a mentett címmel indul", () => {
  it("a logged-in customer sees the SAVED default shipping address, not the old name the cart carries", () => {
    render(<Addresses cart={REGI_KOSAR} customer={VEVO} />)
    expect(mezo("shipping-last-name-input")).toBe("Kratochwill")
    expect(mezo("shipping-first-name-input")).toBe("Balázs")
    expect(mezo("shipping-address-input")).toBe("Róna utca 1-3")
    expect(mezo("shipping-phone-input")).toBe("+36201234567")
  })

  it("the billing address is the saved DEFAULT BILLING one (a different address, so its form is open), the old cart name does not leak in", () => {
    render(<Addresses cart={REGI_KOSAR} customer={VEVO} />)
    expect(mezo("billing-address-input")).toBe("Pesti Gábor utca 35")
    expect(mezo("billing-last-name-input")).toBe("")
    expect(mezo("billing-first-name-input")).toBe("")
  })

  it("after the visitor submitted the address step in this session, the cart's address (their own) is shown again", async () => {
    mentCimSzerkeszteset(window.sessionStorage, "cart-1")
    render(<Addresses cart={REGI_KOSAR} customer={VEVO} />)
    await act(async () => undefined)
    expect(mezo("shipping-last-name-input")).toBe("Gipsz")
    expect(mezo("shipping-first-name-input")).toBe("Jakab")
  })

  it("an edit made for ANOTHER cart does not count", async () => {
    mentCimSzerkeszteset(window.sessionStorage, "cart-masik")
    render(<Addresses cart={REGI_KOSAR} customer={VEVO} />)
    await act(async () => undefined)
    expect(mezo("shipping-last-name-input")).toBe("Kratochwill")
  })

  it("a guest (no account) keeps the cart's address", () => {
    render(<Addresses cart={REGI_KOSAR} customer={null} />)
    expect(mezo("shipping-last-name-input")).toBe("Gipsz")
    expect(mezo("shipping-address-input")).toBe("Róna utca 1-3")
  })

  it("a customer with no saved default address keeps the cart's address", () => {
    render(
      <Addresses
        cart={REGI_KOSAR}
        customer={{ ...(VEVO as object), addresses: [] } as never}
      />,
    )
    expect(mezo("shipping-last-name-input")).toBe("Gipsz")
  })

  it("submitting the address step remembers that the visitor edited it (the step back shows their own address)", async () => {
    render(<Addresses cart={REGI_KOSAR} customer={VEVO} />)
    expect(olvasCimSzerkeszteset(window.sessionStorage, "cart-1")).toBe(false)
    await act(async () => {
      fireEvent.submit(
        screen.getByTestId("submit-address-button").closest("form")!,
      )
    })
    expect(olvasCimSzerkeszteset(window.sessionStorage, "cart-1")).toBe(true)
    expect(setAddresses).toHaveBeenCalled()
  })

  // barracuda #1138: a hibaval visszaterő beküldés (hiányzó mező) nem szerkesztés: a jelölés nem marad, egy újratöltés a mentett címet adja
  it("a submit that comes back with an error leaves no 'edited' mark behind", async () => {
    setAddresses.mockResolvedValue("Hiányzó mező")
    render(<Addresses cart={REGI_KOSAR} customer={VEVO} />)
    await act(async () => {
      fireEvent.submit(
        screen.getByTestId("submit-address-button").closest("form")!,
      )
    })
    expect(olvasCimSzerkeszteset(window.sessionStorage, "cart-1")).toBe(false)
  })

  it("an earlier successful send stays marked when a later submit fails", async () => {
    mentCimSzerkeszteset(window.sessionStorage, "cart-1")
    setAddresses.mockResolvedValue("Hiányzó mező")
    render(<Addresses cart={REGI_KOSAR} customer={VEVO} />)
    await act(async () => {
      fireEvent.submit(
        screen.getByTestId("submit-address-button").closest("form")!,
      )
    })
    expect(olvasCimSzerkeszteset(window.sessionStorage, "cart-1")).toBe(true)
  })
})
