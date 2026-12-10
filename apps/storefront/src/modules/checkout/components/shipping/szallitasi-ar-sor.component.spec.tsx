import { HttpTypes } from "@medusajs/types"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("step=delivery"),
}))

vi.mock("@lib/data/cart", () => ({
  setShippingMethod: vi.fn(),
}))

// a szamitott ar a szerveroldali muvelettol jon: a GLS 0 (a kosar a kuszob folott), a Foxpost fizetos
const SZAMITOTT: Record<string, number | null> = {
  "so-gls": 0,
  "so-foxpost": 1150,
  "so-hiba": null,
}
vi.mock("@lib/data/fulfillment", () => ({
  calculatePriceForShippingOption: vi.fn(async (id: string) =>
    SZAMITOTT[id] === null ? null : { id, amount: SZAMITOTT[id] },
  ),
}))

import Shipping from "./index"

afterEach(cleanup)

/**
 * A SZAMITOTT AR SORA A SZALLITAS LEPESEN (a teszt kirakat QA-ja, 2026-12-10, rendeles #173).
 *
 * MI PIROSIT: ha egy szamitott aru szallitasi mod INGYENES (az ar 0, a kosar a szallitasi kuszob folott) sora kotojelet mutat
 * "Ingyenes" helyett (a `0` hamis volt, ezert a kotojelre esett: a GLS-hazhozszallitas 59 990 Ft-os kosarnal "-" allt, a
 * fizetes lepesen viszont mar "Ingyenes"); ha a fizetos sor ara nem jelenik meg; ha a sor, amelynek az ara NEM jott meg
 * (a szamitas hibaja), "Ingyenes"-t mutat (a kotojel ott marad: nincs ar, nem nulla ar).
 */
function szamitott(id: string, name: string) {
  return {
    id,
    name,
    price_type: "calculated",
    insufficient_inventory: false,
    service_zone: { fulfillment_set: { type: "shipping" } },
  } as unknown as HttpTypes.StoreCartShippingOption
}

const kosar = {
  id: "cart-1",
  email: "proba@example.com",
  shipping_address: { id: "a1", country_code: "hu" },
  billing_address: { id: "a2", country_code: "hu" },
  shipping_methods: [],
  currency_code: "huf",
} as unknown as HttpTypes.StoreCart

describe("a szamitott aru szallitasi mod ara a sorban", () => {
  it("a nulla ar INGYENES, a fizetos ar penzkent, a hianyzo ar kotojel", async () => {
    render(
      <Shipping
        cart={kosar}
        availableShippingMethods={[
          szamitott("so-gls", "GLS házhozszállítás"),
          szamitott("so-foxpost", "Foxpost"),
          szamitott("so-hiba", "Hibás ár"),
        ]}
      />,
    )
    const sorok = () => screen.getAllByTestId("delivery-option-radio")
    // az arak az effekt utan erkeznek meg: a toltes jel eltunik
    await waitFor(() =>
      expect(sorok().some((s) => /Ingyenes/.test(s.textContent ?? ""))).toBe(
        true,
      ),
    )
    const szoveg = (nev: string) =>
      sorok().find((s) => (s.textContent ?? "").includes(nev))?.textContent ??
      ""
    expect(szoveg("GLS házhozszállítás")).toContain("Ingyenes")
    expect(szoveg("GLS házhozszállítás")).not.toMatch(/-\s*$/)
    expect(szoveg("Foxpost")).toMatch(/1\s?150/)
    expect(szoveg("Foxpost")).not.toContain("Ingyenes")
    // a szamitas hibaja: nincs ar, tehat nem "Ingyenes"
    expect(szoveg("Hibás ár")).not.toContain("Ingyenes")
    expect(szoveg("Hibás ár")).toMatch(/-\s*$/)
  })
})
