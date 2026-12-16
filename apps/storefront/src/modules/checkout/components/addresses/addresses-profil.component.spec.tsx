import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@lib/data/cart", () => ({ setAddresses: vi.fn() }))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("step=address"),
}))

vi.mock("@lib/data/ceg-adat", () => ({
  cegAdatKereses: vi.fn(async () => ({ status: "nincs" })),
}))

import Addresses from "./index"

afterEach(cleanup)

const KOSAR_UJ = {
  id: "cart-1",
  email: null,
  region: {
    id: "reg",
    countries: [{ iso_2: "hu", display_name: "Hungary" }],
  },
  shipping_address: null,
  billing_address: null,
} as never
const VEVO = {
  id: "cus_1",
  email: "balazs@example.com",
  first_name: "Balázs",
  last_name: "Kratochwill",
  phone: "+36201234567",
  addresses: [],
} as never
const mezo = (id: string) =>
  (screen.getByTestId(id) as HTMLInputElement | HTMLSelectElement).value

/**
 * A PENZTAR CIM-LEPESE A FIOK ADATAIVAL INDUL (Balazs 2026-12-16 19:18, acrobot 75503/75511). MI PIROSIT: ha egy belepett vevo ures nevvel es telefonnal indul, holott a fiokban van (mindent ujra beirna); ha a
 * kosaron MAR allo cim neve helyett a fiok neve jelenne meg (a kosar adata elol jar: a vevo azt irta be); ha egy vendeg (nincs fiok) kitalalt nevet kapna; ha az orszag a regio egynyelvu rekordjabol "Hungary".
 */
describe("a pénztár cím-lépése a fiók adataival indul", () => {
  it("a logged-in customer with an empty cart address starts with the account's name and phone", () => {
    render(<Addresses cart={KOSAR_UJ} customer={VEVO} />)
    expect(mezo("shipping-last-name-input")).toBe("Kratochwill")
    expect(mezo("shipping-first-name-input")).toBe("Balázs")
    expect(mezo("shipping-phone-input")).toBe("+36201234567")
  })

  it("the name already in the cart's address wins over the account's", () => {
    const kosar = {
      ...(KOSAR_UJ as object),
      shipping_address: {
        first_name: "Anna",
        last_name: "Minta",
        address_1: "Minta utca 12.",
        postal_code: "1111",
        city: "Budapest",
        country_code: "hu",
        phone: "+36301112222",
      },
    } as never
    render(<Addresses cart={kosar} customer={VEVO} />)
    expect(mezo("shipping-last-name-input")).toBe("Minta")
    expect(mezo("shipping-first-name-input")).toBe("Anna")
    expect(mezo("shipping-phone-input")).toBe("+36301112222")
  })

  // MERVE A TESZTEN (2026-12-16, k49): a Medusa a kosarra mar a letrehozaskor rak egy cimet, csak orszaggal; a `[cart]` effekt ezt az ures-nevu cimet a formra irta, es letorolte a fiok nevet
  it("a cart whose address holds only the country (Medusa makes one at creation) does not wipe the account's name and phone", () => {
    const kosar = {
      ...(KOSAR_UJ as object),
      shipping_address: { country_code: "hu" },
    } as never
    render(<Addresses cart={kosar} customer={VEVO} />)
    expect(mezo("shipping-last-name-input")).toBe("Kratochwill")
    expect(mezo("shipping-first-name-input")).toBe("Balázs")
    expect(mezo("shipping-phone-input")).toBe("+36201234567")
  })

  it("a guest starts empty, nothing is invented", () => {
    render(<Addresses cart={KOSAR_UJ} customer={null} />)
    expect(mezo("shipping-last-name-input")).toBe("")
    expect(mezo("shipping-first-name-input")).toBe("")
    expect(mezo("shipping-phone-input")).toBe("")
  })

  it("the country is named in the page's language, not from the region's one-language record", () => {
    render(<Addresses cart={KOSAR_UJ} customer={VEVO} />)
    const orszag = screen.getByTestId(
      "shipping-country-select",
    ) as HTMLSelectElement
    expect(Array.from(orszag.options).map((o) => o.text)).toContain(
      "Magyarország",
    )
  })
})
