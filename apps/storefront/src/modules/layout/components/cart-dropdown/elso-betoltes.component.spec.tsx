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

const kosar = (darab: number) =>
  ({
    id: "cart_kitalalt",
    subtotal: 1000 * darab,
    currency_code: "huf",
    items: [
      {
        id: "item_kitalalt",
        quantity: darab,
        title: "Kitalált termék",
        product_handle: "kitalalt",
        created_at: "2026-10-07T00:00:00Z",
      },
    ],
  }) as never

const nyitva = () => screen.queryByTestId("nav-cart-dropdown") !== null

/*
  A KOSAR MOST A LAP UTAN JON (FE-7). Az elso megerkezes 0-rol N-re visz, es a
  legordulo eddig minden darabszam-valtozasra kinyilt -- tehat minden
  lapbetolteskor kinyilt volna, akinek van kosara. MI PIROSIT: az elso
  megerkezes kinyitja; vagy a valodi valtozas (kosarba tetel) mar nem nyitja.
*/
describe("a kosár-legördülő a kliensoldali betöltés után", () => {
  it("az első megérkezésre nem nyílik ki", () => {
    const { rerender } = render(<CartDropdown cart={null} betoltve={false} />)
    rerender(<CartDropdown cart={kosar(2)} betoltve />)

    expect(nyitva()).toBe(false)
  })

  it("a betöltés utáni változásra kinyílik", () => {
    const { rerender } = render(<CartDropdown cart={null} betoltve={false} />)
    rerender(<CartDropdown cart={kosar(2)} betoltve />)
    act(() => {
      rerender(<CartDropdown cart={kosar(3)} betoltve />)
    })

    expect(nyitva()).toBe(true)
  })
})

/*
  A FEJLEC OSSZEGE A BRUTTO TETELOSSZEG (A v2). MI PIROSIT: ha a fejlec a netto reszosszeget mutatna (Balazs kosara, 2026-12-14: 99 213 Ft a fejlecben, 126 000 Ft a kosarban);
  ha a regi fejlec (osszeg nelkul) osszeget mutatna.
*/
describe("a fejléc összege", () => {
  const brutto = {
    id: "cart_brutto",
    subtotal: 99213,
    item_subtotal: 99213,
    item_tax_total: 26787,
    currency_code: "huf",
    items: [
      {
        id: "i",
        quantity: 1,
        title: "T",
        product_handle: "t",
        created_at: "2026-10-07T00:00:00Z",
      },
    ],
  } as never

  it("az A v2 fejléc a bruttó tételösszeget írja, nem a nettót", () => {
    render(<CartDropdown cart={brutto} betoltve osszegMutat />)
    const szoveg = (document.body.textContent ?? "").replace(/\s/g, "")
    expect(szoveg).toContain("126000Ft")
    expect(szoveg).not.toContain("99213Ft")
  })

  it("a régi fejléc nem ír összeget a gombra", () => {
    render(<CartDropdown cart={brutto} betoltve />)
    expect(screen.queryByText(/126\s?000/)).toBeNull()
  })

  it("a lenyíló panel részösszege ugyanaz a szám, mint a fejléc összege: A v2-ben bruttó, megjegyzés nélkül; a régi fejlécben nettó, a megjegyzésével", () => {
    const nyitott = (osszegMutat: boolean) => {
      const { rerender } = render(
        <CartDropdown cart={null} betoltve={false} osszegMutat={osszegMutat} />,
      )
      rerender(
        <CartDropdown cart={brutto} betoltve osszegMutat={osszegMutat} />,
      )
      act(() => {
        rerender(
          <CartDropdown
            cart={
              {
                ...(brutto as object),
                items: [
                  {
                    id: "i",
                    quantity: 2,
                    title: "T",
                    product_handle: "t",
                    created_at: "2026-10-07T00:00:00Z",
                  },
                ],
              } as never
            }
            betoltve
            osszegMutat={osszegMutat}
          />,
        )
      })
      return screen.getByTestId("cart-subtotal")
    }
    const a2 = nyitott(true)
    expect(a2.getAttribute("data-value")).toBe("126000")
    expect(document.body.textContent).not.toContain("adók nélkül")
    cleanup()
    const regi = nyitott(false)
    expect(regi.getAttribute("data-value")).toBe("99213")
    expect(document.body.textContent).toContain("adók nélkül")
  })
})
