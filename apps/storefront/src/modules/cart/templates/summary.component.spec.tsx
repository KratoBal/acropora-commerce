import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({ useParams: () => ({ countryCode: "hu" }) }))
// the code fields are not under test here
vi.mock("@modules/checkout/components/discount-code", () => ({
  default: () => null,
}))
vi.mock("@modules/checkout/components/gift-card-code", () => ({
  default: () => null,
}))
vi.mock("@modules/common/components/localized-client-link", () => ({
  default: ({
    children,
    href,
    ...rest
  }: {
    children: React.ReactNode
    href: string
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

import Summary from "./summary"

afterEach(cleanup)

const kosar = (over: Record<string, unknown> = {}) =>
  ({
    id: "cart_1",
    currency_code: "huf",
    item_subtotal: 99213,
    item_tax_total: 26787,
    shipping_subtotal: 0,
    shipping_tax_total: 0,
    tax_total: 26787,
    total: 126000,
    shipping_methods: [],
    ...over,
  }) as never

/**
 * A KOSAR ÖSSZEGZÉSE. MI PIROSIT: ha szállítási mód nélkül "0 Ft" állna a szállításnál (Balázs, 2026-12-14: ez ingyenesnek látszik, holott még nem választott); ha a választott mód
 * ára eltűnne; ha a fő gomb nem a nagy narancs szerepét viselné (a fehér a narancson csak nagy szövegnél AA); ha az összegzés címe talpas lenne.
 */
describe("a kosár összegzése", () => {
  it("mód nélkül a szállítás sora azt mondja, hogy a pénztárban választod, nem 0 Ft-ot", () => {
    render(<Summary cart={kosar()} />)
    const sor = screen.getByTestId("cart-shipping")
    expect(sor.textContent).toBe("A pénztárban választod")
    expect(sor.textContent).not.toMatch(/0\s?Ft/)
  })

  it("mód nélkül a fizetendő mellett ott áll, hogy szállítási díj nélküli összeg; választott móddal nem", () => {
    render(<Summary cart={kosar()} />)
    expect(screen.getByTestId("cart-total-note").textContent).toBe(
      "Szállítási díj nélkül",
    )
    cleanup()
    render(<Summary cart={kosar({ shipping_methods: [{ id: "sm_1" }] })} />)
    expect(screen.queryByTestId("cart-total-note")).toBeNull()
  })

  it("választott móddal a szállítás ára áll, a jelölők megmaradnak", () => {
    render(
      <Summary
        cart={kosar({
          shipping_methods: [{ id: "sm_1" }],
          shipping_subtotal: 905.51,
          shipping_tax_total: 244.49,
          total: 127150,
        })}
      />,
    )
    const sor = screen.getByTestId("cart-shipping")
    expect(sor.textContent).toMatch(/1\s?150\s?Ft/)
    expect(sor.getAttribute("data-value")).toBe("1150")
    expect(screen.getByTestId("cart-subtotal").getAttribute("data-value")).toBe(
      "126000",
    )
  })

  it("a végösszeg változását bejelenti a felolvasó (aria-live), a fő gomb a közös fő gomb osztály", () => {
    render(<Summary cart={kosar()} />)
    const osszeg = screen.getByTestId("cart-total")
    expect(osszeg.getAttribute("aria-live")).toBe("polite")
    expect(osszeg.className).toContain("font-num")
    expect(osszeg.className).toContain("text-price-total")
    const gomb = screen.getByTestId("checkout-button")
    expect(gomb.className).toContain("bg-tk-accent")
    expect(gomb.className).toContain("text-button")
    expect(gomb.className).not.toContain("bg-acr-navy")
  })

  it("telefonon a végösszeg és a gomb a képernyő aljára rögzített sávban áll (egyetlen gomb-elem), asztalon a kártyában", () => {
    render(<Summary cart={kosar()} />)
    const sav = screen.getByTestId("checkout-button").parentElement!
    expect(sav.className).toContain("fixed")
    expect(sav.className).toContain("bottom-0")
    expect(sav.className).toContain("small:static")
    expect(screen.getAllByTestId("checkout-button")).toHaveLength(1)
    const savOsszeg = screen.getByTestId("cart-total-bar")
    expect(savOsszeg.textContent).toMatch(/126\s?000\s?Ft/)
    expect(savOsszeg.getAttribute("aria-hidden")).toBe("true")
    expect(savOsszeg.className).toContain("small:hidden")
  })
})
