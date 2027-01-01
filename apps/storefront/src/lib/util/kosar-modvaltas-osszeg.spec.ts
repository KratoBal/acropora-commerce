import { describe, expect, it } from "vitest"

import { kosarAfaKulcs, modvaltasOsszeg } from "./kosar-modvaltas-osszeg"
import type { KosarOsszegek } from "./kosar-osszegek"

const o = (over: Partial<KosarOsszegek> = {}): KosarOsszegek => ({
  currencyCode: "huf",
  itemGross: 20000,
  shippingGross: 3500,
  shippingDiscount: 0,
  discount: 0,
  codFee: 0,
  giftCard: 0,
  points: 0,
  tax: 4251,
  total: 23500,
  ...over,
})

/**
 * A MODVALTAS OSSZEGE (acrobot 75900-75903). MI PIROSIT: ha a kosar regi modjanak dija a kijelolt sor helyett marad; ha ingyenes szallitasu kupon mellett a kijelolt sor dija levonas nelkul marad; ha ismeretlen
 * afakulcsnal az ado sort kitalalt szam mozgatja; ha kevert kulcsu kosarbol egyetlen kulcs lesz.
 */
describe("a módváltás összege", () => {
  it("replaces the cart's old fee with the chosen row's fee", () => {
    const r = modvaltasOsszeg(o(), {
      kosarbanVanMod: true,
      kosarModAfa: 744.88,
      afaKulcs: 0.27,
      dij: 1150,
    })
    expect(r.total).toBe(21150)
    expect(r.shippingGross).toBe(1150)
    // az ÁFA nincs kerekítve: 1150 * 27/127 = 244,488…
    expect(r.tax).toBeCloseTo(4251 - 744.88 + 244.488, 2)
  })

  it("no chosen row: the old fee leaves, nothing takes its place", () => {
    const r = modvaltasOsszeg(o(), {
      kosarbanVanMod: true,
      kosarModAfa: 744.88,
      afaKulcs: 0.27,
      dij: null,
    })
    expect(r.total).toBe(20000)
    expect(r.shippingGross).toBe(0)
  })

  it("a free-shipping coupon takes the chosen row's whole fee off again", () => {
    const r = modvaltasOsszeg(o({ shippingDiscount: 3500, total: 20000 }), {
      kosarbanVanMod: true,
      kosarModAfa: 0,
      afaKulcs: 0.27,
      dij: 1150,
    })
    expect(r.total).toBe(20000)
    expect(r.shippingDiscount).toBe(1150)
  })

  it("an unknown VAT rate leaves the VAT row alone (nothing made up)", () => {
    const r = modvaltasOsszeg(o(), {
      kosarbanVanMod: true,
      kosarModAfa: 744.88,
      afaKulcs: null,
      dij: 0,
    })
    expect(r.tax).toBe(4251)
    expect(r.total).toBe(20000)
  })

  it("the VAT rate comes from the cart's own shipping, else from uniform items, else it is unknown", () => {
    expect(
      kosarAfaKulcs({ shipping_subtotal: 100, shipping_tax_total: 27 }),
    ).toBeCloseTo(0.27)
    expect(
      kosarAfaKulcs({ item_subtotal: 15748, item_tax_total: 4252 }),
    ).toBeCloseTo(0.27, 2)
    // mixed rates (e.g. 27% and 5%): the ratio is not a whole percent
    expect(
      kosarAfaKulcs({ item_subtotal: 10000, item_tax_total: 1835 }),
    ).toBeNull()
    expect(kosarAfaKulcs({ item_subtotal: 0, item_tax_total: 0 })).toBeNull()
  })

  // a subtotal a kupon elotti netto: 15%-os kupon utani adoval 22,95 jonne ki, ingyenes szallitasnal 0
  it("a coupon does not change the rate: the tax before it goes with the subtotal before it", () => {
    expect(
      kosarAfaKulcs({
        item_subtotal: 10000,
        item_tax_total: 2295,
        original_item_tax_total: 2700,
      }),
    ).toBeCloseTo(0.27)
    expect(
      kosarAfaKulcs({
        shipping_subtotal: 100,
        shipping_tax_total: 0,
        original_shipping_tax_total: 27,
      }),
    ).toBeCloseTo(0.27)
  })
})
