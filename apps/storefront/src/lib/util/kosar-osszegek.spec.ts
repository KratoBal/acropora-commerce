import { describe, expect, it } from "vitest"

import { kosarOsszegek } from "./kosar-osszegek"

/**
 * A mert kosár (acrobot, 2026-09-07, teszt bolt): nettó 944,88 + adó 255,12 =
 * bruttó 1200; a szállítás (GLS csomagpont, 2026-09-29): nettó 2755,91 + adó
 * 744,09 = 3500.
 */
const MERT = {
  currency_code: "huf",
  item_subtotal: 944.88,
  item_tax_total: 255.12,
  shipping_subtotal: 2755.91,
  shipping_tax_total: 744.09,
  discount_subtotal: 0,
  tax_total: 999.21,
  total: 4700,
}

describe("a kosár összegei", () => {
  it("a részösszeg és a szállítás BRUTTÓ, a fizetendő a total", () => {
    const o = kosarOsszegek(MERT)
    expect(o.itemGross).toBeCloseTo(1200, 6)
    expect(o.shippingGross).toBeCloseTo(3500, 6)
    expect(o.total).toBe(4700)
    expect(o.currencyCode).toBe("huf")
  })

  it("adó-érték nélkül a nettó marad, és a fizetendő akkor is a total", () => {
    const o = kosarOsszegek({
      ...MERT,
      item_tax_total: undefined,
      shipping_tax_total: undefined,
      tax_total: undefined,
    })
    expect(o.itemGross).toBe(944.88)
    expect(o.shippingGross).toBe(2755.91)
    expect(o.tax).toBe(0)
    expect(o.total).toBe(4700)
  })

  it("a hiányzó mezők nullák, nem NaN", () => {
    const o = kosarOsszegek({ currency_code: "huf" })
    expect(o).toEqual({
      currencyCode: "huf",
      itemGross: 0,
      shippingGross: 0,
      shippingDiscount: 0,
      discount: 0,
      codFee: 0,
      giftCard: 0,
      points: 0,
      tax: 0,
      total: 0,
    })
  })

  it("az ajándékkártya külön sor, és a fizetendő a total marad (495c0007)", () => {
    // 12 700 a termékek, 6 000 az ajándékkártya: a Medusa total-ja már nélküle áll
    const o = kosarOsszegek({
      currency_code: "huf",
      item_subtotal: 10000,
      item_tax_total: 2700,
      credit_line_total: 6000,
      total: 6700,
    })
    expect([o.itemGross, o.giftCard, o.total]).toEqual([12700, 6000, 6700])
  })

  it("the points have their own amount, and the gift card keeps only its own", () => {
    const o = kosarOsszegek({
      currency_code: "huf",
      item_subtotal: 10000,
      item_tax_total: 2700,
      credit_line_total: 5000,
      credit_lines: [{ reference: "loyalty_points", amount: 5000 }],
      total: 7700,
    })
    expect([o.points, o.giftCard, o.total]).toEqual([5000, 0, 7700])
  })
})

/**
 * AZ INGYENES SZÁLLÍTÁSÚ KUPON (card 2cc0fb18, 4/4). A mért kosár a teszt boltban (2026-12-12): egy 990 Ft-os termék, Foxpost
 * 1 150 Ft (nettó 905,51), a kupon a szállítás teljes nettóját viszi. MI PIROSÍT: a szállítás sora a kedvezmény UTÁN jelenik
 * meg (a vevő 0-t látna, a kedvezmény sora nélkül); a szállítási kedvezmény a tételek kedvezményébe is beleszámít (kétszer
 * jelenik meg); a tételkupon kedvezménye elveszik; a Medusa régi, tört kerekítése látszik a vevőnek.
 */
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

describe("az ingyenes szállítású kupon összegei", () => {
  it("a szállítás a kedvezmény ELŐTTI bruttó, a kedvezmény külön sor, a tételeké nulla, a fizetendő a total", () => {
    const o = kosarOsszegek(INGYENES)
    expect(o.shippingGross).toBe(1150)
    expect(o.shippingDiscount).toBe(1150)
    expect(o.discount).toBe(0)
    expect(o.total).toBe(990)
  })

  it("tételkupon és szállítási kupon együtt: a tételek kedvezménye a szállításié nélkül marad", () => {
    const o = kosarOsszegek({
      ...INGYENES,
      discount_subtotal: 905.51 + 100,
      total: 890,
    })
    expect(o.shippingDiscount).toBe(1150)
    expect(o.discount).toBe(100)
  })

  it("szállítási kupon nélkül a tételkedvezmény változatlan, és nincs szállítási kedvezmény sor", () => {
    const o = kosarOsszegek({
      ...INGYENES,
      shipping_total: 1150,
      shipping_tax_total: 244.49,
      discount_subtotal: 100,
    })
    expect(o.shippingGross).toBe(1150)
    expect(o.shippingDiscount).toBe(0)
    expect(o.discount).toBe(100)
  })

  it("részleges szállítási kedvezménynél csak a kedvezmény sora jelenik meg, a szállítás a teljes ár", () => {
    const o = kosarOsszegek({
      ...INGYENES,
      shipping_total: 575,
      discount_subtotal: 452.76,
    })
    expect(o.shippingGross).toBe(1150)
    expect(o.shippingDiscount).toBe(575)
    expect(o.discount).toBe(0)
  })

  it("a kedvezmény ELŐTTI mezők nélkül a régi nettó + adó számolás marad", () => {
    const o = kosarOsszegek({
      currency_code: "huf",
      shipping_subtotal: 2755.91,
      shipping_tax_total: 744.09,
    })
    expect(o.shippingGross).toBeCloseTo(3500, 6)
    expect(o.shippingDiscount).toBe(0)
  })
})

/*
  AZ UTÁNVÉT KEZELÉSI DÍJA NEM TÉTEL A VEVŐ SZEMÉBEN (Balázs, 2026-12-14, 0a1b0ee6): a teszt boltban a 126 000 Ft-os termék mellett a
  Részösszeg 126 450 Ft volt, mert a 450 Ft-os díj tétel-sorként benne ült. Mi pirosít: a díj a részösszegben marad; a díj nem kap saját
  értéket; egy termék-tétel díjnak számít; a fizetendő nem a total.
*/
describe("az utánvét kezelési díja", () => {
  const dij = {
    metadata: { acropora_line_item_kind: "fee", fee_type: "cash_on_delivery" },
    total: 450,
  }
  const termek = { metadata: null, total: 126000 }

  it("kijön a részösszegből, saját sora van, a fizetendő a total marad", () => {
    const o = kosarOsszegek({
      currency_code: "huf",
      item_subtotal: 99566.93,
      item_tax_total: 26883.07,
      total: 126450,
      items: [dij, termek],
    })
    expect([o.itemGross, o.codFee, o.total]).toEqual([126000, 450, 126450])
  })

  it("díj nélkül nulla, és a részösszeg változatlan", () => {
    const o = kosarOsszegek({
      currency_code: "huf",
      item_subtotal: 1000,
      item_tax_total: 270,
      items: [termek],
    })
    expect([o.itemGross, o.codFee]).toEqual([1270, 0])
  })

  it("tételek nélkül (régi hívó) a díj a részösszegben marad, nem tűnik el", () => {
    const o = kosarOsszegek({
      currency_code: "huf",
      item_subtotal: 1000,
      item_tax_total: 270,
    })
    expect([o.itemGross, o.codFee]).toEqual([1270, 0])
  })
})

/**
 * A TÉTELKUPON (mérve a teszt boltban 2026-12-25-én: 8 000 Ft-os tétel, 10%). Az `item_subtotal` a kedvezmény előtti
 * nettó, az `item_tax_total` a kedvezmény utáni adó. MI PIROSÍT: a részösszeg 7 830 (a kettő összege), a kedvezmény -630
 * (a nettó) a 8 000 és -800 helyett.
 */
describe("tételkupon", () => {
  const MERT_KUPON = {
    currency_code: "huf",
    item_subtotal: 6299.212598425197,
    item_tax_total: 1530.708661417323,
    original_item_total: 8000,
    item_total: 7200,
    discount_subtotal: 629.9212598425197,
    tax_total: 1530.708661417323,
    total: 7200,
  }

  it("a részösszeg a kedvezmény előtti bruttó, a kedvezmény bruttó, a különbségük a fizetendő", () => {
    const o = kosarOsszegek(MERT_KUPON)
    expect([o.itemGross, o.discount, o.total]).toEqual([8000, 800, 7200])
  })

  it("ingyenes szállítású kupon mellett a szállítási kedvezmény nem kerül a tételek kedvezményébe", () => {
    const o = kosarOsszegek({
      ...INGYENES,
      original_item_total: 990,
      item_total: 990,
    })
    expect([o.itemGross, o.discount, o.shippingDiscount]).toEqual([
      990, 0, 1150,
    ])
  })
})
