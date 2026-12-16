import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@lib/data/cart", () => ({ setAddresses: vi.fn() }))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("step=address"),
}))
const ceg = vi.hoisted(() => ({ kereses: vi.fn() }))
vi.mock("@lib/data/ceg-adat", () => ({
  cegAdatKereses: (...args: unknown[]) => ceg.kereses(...args),
}))

import Addresses from "./index"

const TALALAT = {
  status: "found" as const,
  nev: "NAV Kft.",
  cim: { iranyitoszam: "1135", varos: "Budapest", utca: "Teszt út 5." },
}
const KOSAR = {
  id: "cart-1",
  email: "minta@example.com",
  region: { id: "reg", countries: [{ iso_2: "hu", display_name: "Hungary" }] },
  shipping_address: null,
  billing_address: null,
} as never

beforeEach(() => {
  vi.useFakeTimers()
  ceg.kereses.mockReset().mockResolvedValue(TALALAT)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const ertek = (id: string) => (screen.getByTestId(id) as HTMLInputElement).value
const nevre = (nev: string) =>
  document.querySelector(`[name="${nev}"]`) as HTMLInputElement
const gepel = async (adoszam: string) => {
  fireEvent.change(screen.getByTestId("adoszam-mezo"), {
    target: { value: adoszam },
  })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(700)
  })
}

/**
 * A PENZTAR CEGES VASARLASA AZ ADOSZAMBOL KITOLT (Balazs 2026-12-16 19:18, acrobot 75504). MI PIROSIT: ha a talalat nem toltene a cegnevet; ha a vevo kezzel irt cegnevere ra irna; ha a szallitasi cimet (a csomag uti celja) a
 * cég szekhelye felulirna; ha a KULON szamlazasi cim nem kapna meg a cegnevet es a szekhely cimet; ha a nem ceges vasarlas keresne; ha a kosaron mar allo adoszamra a lap megnyitasakor keresne.
 */
describe("a pénztár céges vásárlása az adószámból tölt", () => {
  it("fills the company name of the shipping form, never the delivery address", async () => {
    render(<Addresses cart={KOSAR} customer={null} />)
    fireEvent.click(screen.getByTestId("ceges-vasarlas-pipa"))
    fireEvent.change(screen.getByTestId("shipping-address-input"), {
      target: { value: "Csomag utca 3." },
    })
    await gepel("10773381-2-44")
    expect(ceg.kereses).toHaveBeenCalledWith("10773381")
    expect(ertek("shipping-company-input")).toBe("NAV Kft.")
    expect(ertek("shipping-address-input")).toBe("Csomag utca 3.")
    expect(screen.getByTestId("ceg-kitoltve")).toBeTruthy()
  })

  it("keeps a company name the visitor typed", async () => {
    render(<Addresses cart={KOSAR} customer={null} />)
    fireEvent.click(screen.getByTestId("ceges-vasarlas-pipa"))
    fireEvent.change(screen.getByTestId("shipping-company-input"), {
      target: { value: "Saját Bt." },
    })
    await gepel("10773381-2-44")
    expect(ertek("shipping-company-input")).toBe("Saját Bt.")
  })

  it("fills the SEPARATE billing address with the company name and the seat", async () => {
    render(<Addresses cart={KOSAR} customer={null} />)
    fireEvent.click(screen.getByTestId("ceges-vasarlas-pipa"))
    fireEvent.click(screen.getByTestId("billing-address-checkbox"))
    fireEvent.change(nevre("billing_address.city"), {
      target: { value: "Saját város" },
    })
    await gepel("10773381-2-44")
    expect(ertek("billing-company-input")).toBe("NAV Kft.")
    expect(ertek("billing-postal-input")).toBe("1135")
    expect(ertek("billing-address-input")).toBe("Teszt út 5.")
    // the typed city stays
    expect(nevre("billing_address.city").value).toBe("Saját város")
  })

  it("a not-found answer fills nothing", async () => {
    ceg.kereses.mockResolvedValue({ status: "nincs" })
    render(<Addresses cart={KOSAR} customer={null} />)
    fireEvent.click(screen.getByTestId("ceges-vasarlas-pipa"))
    await gepel("10773381-2-44")
    expect(ceg.kereses).toHaveBeenCalled()
    expect(ertek("shipping-company-input")).toBe("")
    expect(screen.queryByTestId("ceg-kitoltve")).toBeNull()
  })

  it("a cart that already holds a tax number opens without a search; a non-company purchase never searches", async () => {
    const kosar = {
      ...(KOSAR as object),
      billing_address: {
        company: "Régi Kft.",
        metadata: { tax_id: "10773381-2-44" },
        address_1: "x",
        postal_code: "1111",
        city: "Budapest",
        country_code: "hu",
      },
    } as never
    render(<Addresses cart={kosar} customer={null} />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700)
    })
    expect(ceg.kereses).not.toHaveBeenCalled()
    cleanup()
    render(<Addresses cart={KOSAR} customer={null} />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700)
    })
    expect(ceg.kereses).not.toHaveBeenCalled()
  })
})
