import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import CartTotals from "./index"

afterEach(cleanup)

/**
 * A MERT SZAMOK (acrobot, 2026-09-07, egy valodi kosaron a teszt bolton):
 *
 *     item_subtotal    944,88   (NETTO)
 *     item_tax_total   255,12
 *     total          1200,00   (BRUTTO)
 *
 * A termeklapon 1200 Ft all. Ha a kosar reszosszege 944,88-at mutatna, a vevo
 * ket kulonbozo szamot latna UGYANARRA a termekre.
 */
const MERT = {
  currency_code: "huf",
  item_subtotal: 944.88,
  item_tax_total: 255.12,
  shipping_subtotal: 0,
  discount_subtotal: 0,
  tax_total: 255.12,
  total: 1200,
}

describe("a kosár összegzése", () => {
  it("a részösszeg BRUTTÓ: a nettó és az adó összege", () => {
    render(<CartTotals totals={MERT} />)

    // A `data-value` a NYERS szam, tehat a formazastol fuggetlenul allithato.
    expect(screen.getByTestId("cart-subtotal")).toHaveAttribute(
      "data-value",
      "1200",
    )
  })

  /**
   * ES AZ ISMERT POZITIV KONTROLL: a netto ertek NEM jelenik meg a vevonek.
   *
   * === EGY HALOTT ALLITAS, AMIT A KALIBRACIO FOGOTT MEG ===
   *
   * Ez a sor eloszor `944`-re keresett, es a rontas (netto reszosszeg) mellett
   * ZOLD MARADT -- vagyis semmit nem mert. Az ok: a formazo EGESZ forintra
   * kerekit, tehat a lapon soha nem all "944", hanem "945 Ft".
   *
   * Ugyanaz az alak, amit masoknak egesz nap irok: egy tagado allitas, ami
   * olyan szoveget keres, ami elo sem fordul, ALLANDOAN igaz. A szamot ezert a
   * KIIRT alakbol kell venni, nem a bemenetbol.
   */
  it("a nettó részösszeg sehol nem áll a lapon", () => {
    const { container } = render(<CartTotals totals={MERT} />)

    expect(container.textContent ?? "").not.toContain("945")
    // ES A POZITIV FELE: a brutto ERTEK viszont OTT all, kiirva. A tagolo
    // szokoz (2026-10-05 ota a negyjegyu is tagolt: "1 200 Ft") nem resze az
    // allitasnak, ezert a szam a szokozok nelkuli szovegben keresendo.
    expect((container.textContent ?? "").replace(/\s/g, "")).toContain("1200")
  })

  /**
   * AZ "EBBOL" SZO A LENYEG: e nelkul a vevo hozzaadja a fejeben, es 1455-ot
   * szamol 1200 helyett.
   */
  it("az adó sora INFORMÁCIÓS, és ezt a szó mondja meg", () => {
    render(<CartTotals totals={MERT} />)

    expect(screen.getByText("Ebből áfa")).toBeTruthy()
  })

  it("a fizetendő a total, változatlanul", () => {
    render(<CartTotals totals={MERT} />)

    expect(screen.getByTestId("cart-total")).toHaveAttribute(
      "data-value",
      "1200",
    )
  })

  /**
   * A HIANYZO ADO-ERTEK NEM NULLA, HANEM ISMERETLEN -- de a kiiras itt nem
   * tud mast tenni, mint a nettot mutatni. Az allitas azert all itt, hogy ez a
   * viselkedes KIMONDVA legyen: ha valaha valtozik, latszik.
   */
  it("adó-érték nélkül a nettó áll ott, és a fizetendő akkor is a total", () => {
    render(
      <CartTotals
        totals={{ ...MERT, item_tax_total: undefined, tax_total: undefined }}
      />,
    )

    expect(screen.getByTestId("cart-subtotal")).toHaveAttribute(
      "data-value",
      "944.88",
    )
    expect(screen.getByTestId("cart-total")).toHaveAttribute(
      "data-value",
      "1200",
    )
  })

  /**
   * A SZALLITAS SORA IS BRUTTO (merve 2026-09-29, GLS csomagpont 3500 Ft a teszt
   * bolton): a netto 2756 nem allhat a lapon, a brutto 3500 igen.
   */
  it("a szállítás BRUTTÓ: a nettó és az adó összege, a nettó nem áll a lapon", () => {
    const { container } = render(
      <CartTotals
        totals={{
          ...MERT,
          item_subtotal: 787.4015748031496,
          item_tax_total: 212.5984251968504,
          shipping_subtotal: 2755.9055118110236,
          shipping_tax_total: 744.0944881889764,
          tax_total: 956.6929133858268,
          total: 4500,
        }}
      />,
    )

    expect(
      Number(screen.getByTestId("cart-shipping").getAttribute("data-value")),
    ).toBeCloseTo(3500, 6)
    const szoveg = (container.textContent ?? "").replace(/\s/g, "")
    expect(szoveg).toContain("3500")
    expect(szoveg).not.toContain("2756")
  })
})

/**
 * AZ INGYENES SZÁLLÍTÁSÚ KUPON A PÉNZTÁR OLDALSÁVJÁN (card 2cc0fb18, 4/4; mérve a teszt boltban 2026-12-12). MI PIROSÍT: a
 * szállítás sora a kedvezmény utáni összeget mutatja, a kedvezmény nem külön sor; a szállítási kedvezmény sora hiányzik vagy
 * a tételkedvezmény sorában duplán jelenik meg; kupon nélkül mégis megjelenik a sor.
 */
describe("az ingyenes szállítású kupon sorai", () => {
  const INGYENES = {
    currency_code: "huf",
    item_subtotal: 779.53,
    item_tax_total: 210.47,
    shipping_subtotal: 905.51,
    shipping_tax_total: 0,
    shipping_total: 0,
    original_shipping_total: 1150,
    original_shipping_subtotal: 905.51,
    discount_subtotal: 905.51,
    tax_total: 210.47,
    total: 990,
  }

  it("a szállítás a teljes bruttó, a kedvezmény külön sor, a tételkedvezmény sora nincs, a fizetendő 990", () => {
    render(<CartTotals totals={INGYENES} />)
    expect(screen.getByTestId("cart-shipping")).toHaveAttribute(
      "data-value",
      "1150",
    )
    expect(screen.getByTestId("cart-shipping-discount")).toHaveAttribute(
      "data-value",
      "1150",
    )
    expect(screen.queryByTestId("cart-discount")).toBeNull()
    expect(screen.getByTestId("cart-total")).toHaveAttribute(
      "data-value",
      "990",
    )
  })

  it("kupon nélkül nincs szállítási kedvezmény sor", () => {
    render(
      <CartTotals
        totals={{
          ...INGYENES,
          shipping_total: 1150,
          shipping_tax_total: 244.49,
          discount_subtotal: 0,
          total: 2140,
        }}
      />,
    )
    expect(screen.queryByTestId("cart-shipping-discount")).toBeNull()
  })
})

/*
  AZ UTÁNVÉT KEZELÉSI DÍJA A LEADÁS ELŐTTI ÖSSZEGZŐBEN KÜLÖN SOR (Balázs, 2026-12-14, 0a1b0ee6). MI PIROSIT: a díj a részösszegben marad;
  a díj nem kap saját sort; díj nélkül is megjelenik egy üres díj-sor.
*/
describe("az utánvét díja az összegzőben", () => {
  const DIJAS = {
    currency_code: "huf",
    item_subtotal: 99566.93,
    item_tax_total: 26883.07,
    total: 126450,
    items: [
      {
        metadata: {
          acropora_line_item_kind: "fee",
          fee_type: "cash_on_delivery",
        },
        total: 450,
      },
      { metadata: null, total: 126000 },
    ],
  }
  it("saját sor, és a részösszegben nincs benne", () => {
    render(<CartTotals totals={DIJAS} />)
    expect(screen.getByTestId("cart-cod-fee")).toHaveAttribute(
      "data-value",
      "450",
    )
    expect(screen.getByText("Utánvét kezelési díj")).toBeInTheDocument()
    expect(screen.getByTestId("cart-subtotal")).toHaveAttribute(
      "data-value",
      "126000",
    )
  })
  it("díj nélkül nincs díj-sor", () => {
    render(<CartTotals totals={MERT} />)
    expect(screen.queryByTestId("cart-cod-fee")).toBeNull()
  })
})

/** A SZALLITAS MEG NINCS KIVALASZTVA (A v2 penztar cim-lepese, Picasso 72867): a "0 Ft" hamisan azt allitana, hogy ingyenes. MI PIROSIT: ha a jelzovel is "0 Ft" allna; ha a Fizetendo alatt nem lenne a "Szallitasi dij nelkul"; ha a jelzo nelkuli (regi) sor valtozna. */
describe("a kosár összegzése, amíg a szállítás nincs kiválasztva", () => {
  it("with the flag: 'in the next step' instead of the amount, and the note under the payable; without it the amount as before", () => {
    const { unmount } = render(<CartTotals totals={MERT} szallitasKesobb />)
    expect(screen.queryByTestId("cart-shipping")).toBeNull()
    expect(screen.getByTestId("cart-shipping-kesobb").textContent).toBe(
      "a következő lépésben",
    )
    expect(screen.getByTestId("cart-total-szallitas-nelkul").textContent).toBe(
      "Szállítási díj nélkül",
    )
    unmount()
    render(<CartTotals totals={MERT} />)
    expect(screen.getByTestId("cart-shipping")).toBeTruthy()
    expect(screen.queryByTestId("cart-shipping-kesobb")).toBeNull()
    expect(screen.queryByTestId("cart-total-szallitas-nelkul")).toBeNull()
  })
})

// the "still counts the earlier method" line is only true when the cart already has a method; the stylesheet shows it while a point is pending
describe("the line about the earlier shipping method", () => {
  it("is there only when the cart has a shipping method", () => {
    render(<CartTotals totals={MERT} />)
    expect(screen.queryByTestId("cart-shipping-fuggoben")).toBeNull()
    cleanup()
    render(<CartTotals totals={MERT} vanSzallitasiMod />)
    expect(screen.getByTestId("cart-shipping-fuggoben")).toBeInTheDocument()
  })
})

// card 125456f5: nothing to deliver (a gift card): no shipping row, no discount of it, no note about it
describe("a kosár összegzése, ha nincs mit szállítani", () => {
  it("says nothing about shipping, even while no method is chosen", () => {
    render(<CartTotals totals={MERT} szallitasKesobb nincsSzallitas />)
    expect(screen.queryByTestId("cart-shipping")).toBeNull()
    expect(screen.queryByTestId("cart-shipping-kesobb")).toBeNull()
    expect(screen.queryByTestId("cart-total-szallitas-nelkul")).toBeNull()
    expect(screen.getByTestId("cart-total")).toBeTruthy()
  })
})
