import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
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

import { A2Provider } from "@modules/common/a2-context"

import CartDropdown from "./index"

afterEach(cleanup)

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
    id: "cart_gomb",
    subtotal: 99212.6,
    item_subtotal: 99212.6,
    item_tax_total: 26787.4,
    currency_code: "huf",
    items,
  }) as never

/** The panel opens on a change after the first arrival (see elso-betoltes): from empty to product, then product with a changed quantity. */
function nyitottPanel(a2: boolean) {
  const fa = (cart: unknown, betoltve: boolean) => (
    <A2Provider ertek={a2}>
      <CartDropdown cart={cart as never} betoltve={betoltve} osszegMutat />
    </A2Provider>
  )
  const { rerender } = render(fa(null, false))
  rerender(fa(kosar([TERMEK]), true))
  act(() => {
    rerender(fa(kosar([{ ...TERMEK, quantity: 2 }]), true))
  })
}

/**
 * A KOSAR-LEGORDULO GOMBJA A SZINTBOL (Picasso Gomb-szintek, 3/4): a legordulo egyetlen fo muvelete ("Kosar megtekintese") a kompakt elsodleges. MI PIROSIT: ha az A v2-ben nem a kompakt szint (#c94f14, 44 px); ha a kapcsolo
 * nelkuli oldal valtozna (a regi fekete gomb).
 */
describe("a kosár-legördülő gombja", () => {
  it("without the switch: the old button", () => {
    nyitottPanel(false)
    expect(screen.getByTestId("go-to-cart-button").className).toContain(
      "bg-black",
    )
  })

  it("with the switch: the compact primary level", () => {
    nyitottPanel(true)
    const osztalyok = screen
      .getByTestId("go-to-cart-button")
      .className.split(" ")
    expect(osztalyok).toContain("bg-tk-accent-press")
    expect(osztalyok).toContain("h-[var(--touch)]")
    expect(osztalyok).not.toContain("bg-black")
  })

  /*
    A "FEDEZD FEL" GOMB AZ URES LEGORDULOBEN (barracuda 73201): az A v2-ben masodlagos, a regi oldalon VALTOZATLAN (az A2Button a regi Button-nak a variant-ot atadja, ezert a variant csak az A v2 agon all). MI PIROSIT: ha a
    variant a kapcsolo nelkul is atmegy (a regi gomb elsodlegesbol masodlagosra valtana); ha az A v2-ben nem a masodlagos (korvonalas).
  */
  const urespanel = (a2: boolean) => {
    render(
      <A2Provider ertek={a2}>
        <CartDropdown cart={kosar([])} betoltve osszegMutat />
      </A2Provider>,
    )
    // a lenyilo hover-re nyilik (a kulso burok onMouseEnter-je)
    fireEvent.mouseEnter(screen.getByTestId("nav-cart-link").closest("div")!)
  }

  it("empty panel without the switch: the discover button keeps the old primary look", () => {
    urespanel(false)
    const gomb = screen.getByText("Termékek felfedezése")
    expect(gomb.className).toContain("bg-black")
  })

  it("empty panel with the switch: the discover button is the outlined secondary level", () => {
    urespanel(true)
    const gomb = screen.getByText("Termékek felfedezése")
    expect(gomb.className.split(" ")).toContain("border-tk-ink")
    expect(gomb.className).not.toContain("bg-black")
  })
})
