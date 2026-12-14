import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  usePathname: () => "/hu/termek/kitalalt",
  useParams: () => ({ countryCode: "hu" }),
}))
vi.mock("@modules/common/components/delete-button", () => ({
  default: () => null,
}))
vi.mock("@modules/common/components/line-item-options", () => ({
  default: () => null,
}))
vi.mock("@modules/common/components/line-item-price", () => ({
  default: () => null,
}))
vi.mock("@modules/products/components/thumbnail", () => ({
  default: () => null,
}))

import CartDropdown from "./index"

afterEach(cleanup)

/*
  AZ UTÁNVÉT KEZELÉSI DÍJA NEM TÉTEL (Balázs, 2026-12-14, 0a1b0ee6; a képe: a lenyílóban kép nélküli sor, Mennyiség 1, Eltávolítás
  gombbal, a számláló 2-t mutatott egy termékre). MI PIROSIT: a díj a listában áll; a számláló a díjat is számolja; a díj a
  részösszegben marad (126 450 Ft 126 000 helyett).
*/
const DIJ = {
  id: "item_dij",
  quantity: 1,
  title: "Utánvét kezelési díj",
  total: 450,
  subtotal: 354.33,
  metadata: { acropora_line_item_kind: "fee", fee_type: "cash_on_delivery" },
  created_at: "2026-12-14T19:00:00Z",
}
const TERMEK = {
  id: "item_termek",
  quantity: 1,
  title: "Tropic Creations Roller Cleaner",
  product_handle: "roller",
  total: 126000,
  subtotal: 99212.6,
  created_at: "2026-12-14T18:00:00Z",
}
const kosar = (items: unknown[]) =>
  ({
    id: "cart_dij",
    subtotal: 99566.93,
    item_subtotal: 99566.93,
    item_tax_total: 26883.07,
    currency_code: "huf",
    items,
  }) as never

/** The panel opens on a change after the first arrival (see elso-betoltes): a change from the product alone to product + fee. */
function nyitottPanel() {
  const { rerender } = render(
    <CartDropdown cart={null} betoltve={false} osszegMutat />,
  )
  rerender(<CartDropdown cart={kosar([TERMEK])} betoltve osszegMutat />)
  act(() => {
    rerender(
      <CartDropdown
        cart={kosar([{ ...TERMEK, quantity: 2 }, DIJ])}
        betoltve
        osszegMutat
      />,
    )
  })
}

describe("az utánvét díja a kosár-lenyílóban", () => {
  it("a számláló csak a termékeket számolja", () => {
    render(<CartDropdown cart={kosar([TERMEK, DIJ])} betoltve osszegMutat />)
    expect(screen.getByTestId("nav-cart-darab").textContent).toBe("1")
  })

  it("a díj nincs a listában, és a részösszeg a díj nélküli bruttó", () => {
    nyitottPanel()
    expect(screen.getAllByTestId("cart-item")).toHaveLength(1)
    expect(document.body.textContent).not.toContain("Utánvét kezelési díj")
    expect(screen.getByTestId("cart-subtotal").getAttribute("data-value")).toBe(
      "126000",
    )
  })
})
