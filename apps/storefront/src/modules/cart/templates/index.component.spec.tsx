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
// the items template draws the step indicator, then the band it is given, then the title: the mock keeps that order
vi.mock("./items", () => ({
  default: ({ sav }: { sav?: unknown }) => (
    <div data-testid="x-items">
      <div data-testid="x-lepesjelzo" />
      {sav as never}
      <h1 data-testid="x-cim" />
    </div>
  ),
}))
vi.mock("./summary", nincs)

import CartTemplate from "./index"

afterEach(cleanup)

const KOSAR = {
  id: "cart_1",
  currency_code: "huf",
  items: [{ id: "i1", quantity: 1 }],
  // the cart's own summary says 33 000 (a fee line is in it); the backend's goods total below is what the bar uses
  item_subtotal: 25984,
  item_tax_total: 7016,
} as never

const FOX = { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 } as const

const lap = (
  szallitas?: { sorok: (typeof FOX)[]; arukOsszege: number | null } | null,
) =>
  render(
    <CartTemplate
      cart={KOSAR}
      customer={null}
      countryCode="hu"
      a2={
        szallitas === undefined
          ? undefined
          : { szallitas: szallitas as never, t: translator("hu") }
      }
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

  it("with it the bar stands between the step indicator and the title and counts from the BACKEND's goods total, not from the cart's own summary", () => {
    lap({ sorok: [FOX], arukOsszege: 12500 })
    const sav = screen.getByTestId("ingyenes-szallitas-sav")
    expect(
      (
        screen.getByTestId("ingyenes-szallitas-szoveg").textContent ?? ""
      ).replace(/\s/g, ""),
    ).toBe("Még17500Ftazingyenesszállításig(Foxpostcsomagpont)")
    // between the step indicator and the title: the indicator is the navigation, the bar speaks of the contents
    const sorrend = Array.from(screen.getByTestId("x-items").children)
    const jelzo = screen.getByTestId("x-lepesjelzo")
    const cim = screen.getByTestId("x-cim")
    const savHelye = sorrend.findIndex((e) => e.contains(sav))
    expect(savHelye).toBeGreaterThan(sorrend.indexOf(jelzo))
    expect(savHelye).toBeLessThan(sorrend.indexOf(cim))
  })

  it("a fee line in the cart's summary (33 000 with it) does not reach the threshold: the backend total (without it) decides", () => {
    // the summary of this cart is above the 30 000 threshold, the goods total of the backend is 5 200
    lap({ sorok: [FOX], arukOsszege: 5200 })
    expect(
      screen.getByTestId("ingyenes-szallitas-sav").getAttribute("data-eleri"),
    ).toBe("nem")
    expect(
      (
        screen.getByTestId("ingyenes-szallitas-szoveg").textContent ?? ""
      ).replace(/\s/g, ""),
    ).toContain("Még24800Ft")
  })

  it("with no lines, no answer or no total there is no bar", () => {
    lap(null)
    expect(screen.queryByTestId("ingyenes-szallitas-sav")).toBeNull()
    cleanup()
    lap({ sorok: [FOX], arukOsszege: null })
    expect(screen.queryByTestId("ingyenes-szallitas-sav")).toBeNull()
  })
})

// card 125456f5: a gift card goes by e-mail, so no free-shipping bar is drawn over it
describe("a csak ajándékkártyás kosár oldala", () => {
  it("has no free-shipping bar, even with the shop's lines and a total", () => {
    render(
      <CartTemplate
        cart={
          {
            ...(KOSAR as object),
            items: [
              {
                id: "i1",
                quantity: 1,
                metadata: { acropora_line_item_kind: "gift_card" },
              },
            ],
          } as never
        }
        customer={null}
        countryCode="hu"
        a2={{
          szallitas: { sorok: [FOX], arukOsszege: 12500 } as never,
          t: translator("hu"),
        }}
      />,
    )
    expect(screen.queryByTestId("ingyenes-szallitas-sav")).toBeNull()
  })
})
