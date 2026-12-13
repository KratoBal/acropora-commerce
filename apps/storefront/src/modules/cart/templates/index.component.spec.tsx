import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { translator } from "@lib/i18n/dictionary"

// the children are not under test here: only where the A v2 bar stands and what it is given
const nincs = vi.hoisted(() => () => ({ default: () => null }))
vi.mock("../components/pickup-notice", nincs)
vi.mock("../components/pickup-notice/split-notice", nincs)
vi.mock("../components/elkelt-ertesites", nincs)
vi.mock("../components/foglalas-sorok", nincs)
vi.mock("../components/atvetel-fizetes", nincs)
vi.mock("../components/empty-cart-message", nincs)
vi.mock("../components/sign-in-prompt", nincs)
vi.mock("./items", nincs)
vi.mock("./summary", nincs)

import CartTemplate from "./index"

afterEach(cleanup)

const KOSAR = {
  id: "cart_1",
  currency_code: "huf",
  items: [{ id: "i1", quantity: 1 }],
  // 12 500 Ft goods total with tax: net 9 843 + tax 2 657
  item_subtotal: 9843,
  item_tax_total: 2657,
} as never

const FOX = { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 } as const

const lap = (a2?: { sorok: (typeof FOX)[] | null }) =>
  render(
    <CartTemplate
      cart={KOSAR}
      customer={null}
      countryCode="hu"
      a2={a2 ? { sorok: a2.sorok as never, t: translator("hu") } : undefined}
    />,
  )

/**
 * AZ INGYENES SZALLITAS SAVJA A KOSAR OLDALON (A v2, a kapcsolo mogott; az oldal dont, a sablon csak kirajzolja). MI PIROSIT: ha a kapcsolo nelkul (nincs `a2`) a sav megjelenne; ha a sav a tetelek ALATT vagy mas oszlopban
 * allna; ha a hianyzo osszeg nem a kosar bruttó aruertekebol (netto + ado) szamolodna; ha a sorok nelkul (nincs valasz) is sav lenne.
 */
describe("a kosár oldal az ingyenes szállítás sávjával", () => {
  it("without the A v2 look there is no bar", () => {
    lap()
    expect(screen.queryByTestId("ingyenes-szallitas-sav")).toBeNull()
  })

  it("with it the bar stands in the left column and counts from the gross goods total", () => {
    lap({ sorok: [FOX] })
    const sav = screen.getByTestId("ingyenes-szallitas-sav")
    expect(sav).toBeTruthy()
    expect(
      (
        screen.getByTestId("ingyenes-szallitas-szoveg").textContent ?? ""
      ).replace(/\s/g, ""),
    ).toBe("Még17500Ftazingyenesszállításig(Foxpostcsomagpont)")
    // the left column: the one that holds the items
    expect(sav.parentElement?.className).toContain("flex-col")
  })

  it("with no lines (no answer) there is no bar", () => {
    lap({ sorok: null })
    expect(screen.queryByTestId("ingyenes-szallitas-sav")).toBeNull()
  })
})
