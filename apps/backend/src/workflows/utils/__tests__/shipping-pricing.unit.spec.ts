import { ShippingPricingSettings } from "../../../modules/commerce-settings/accessor"
import {
  ACROPORA_LINE_ITEM_KIND_METADATA_KEY,
  calculateGoodsTotal,
} from "../goods-total"
import { calculateShippingPrice } from "../shipping-pricing"

const settings: ShippingPricingSettings = {
  shipping_gls_normal_huf: 1_990,
  shipping_gls_heavy_huf: 5_990,
  shipping_foxpost_huf: 1_490,
  free_shipping_threshold_gls_huf: 50_000,
  free_shipping_threshold_foxpost_huf: 30_000,
}

const price = (
  role: Parameters<typeof calculateShippingPrice>[0]["role"],
  goodsTotalHuf: number
) => calculateShippingPrice({ role, goodsTotalHuf, settings })

describe("shipping pricing policy", () => {
  // the threshold is per carrier (Balázs, 2026-10-28): Foxpost 30 000, GLS 50 000
  it.each([49_599, 49_600, 49_999])(
    "keeps normal GLS paid below its 50 000 HUF threshold at %i HUF",
    (goodsTotalHuf) => {
      expect(price("GLS_NORMAL", goodsTotalHuf)).toBe(1_990)
    }
  )

  it.each([50_000, 50_001])(
    "makes normal GLS free at %i HUF",
    (goodsTotalHuf) => {
      expect(price("GLS_NORMAL", goodsTotalHuf)).toBe(0)
    }
  )

  it.each([0, 29_599, 29_999])(
    "keeps Foxpost paid below its 30 000 HUF threshold at %i HUF",
    (goodsTotalHuf) => {
      expect(price("FOXPOST", goodsTotalHuf)).toBe(1_490)
    }
  )

  it.each([30_000, 30_001, 49_999, 50_000])(
    "makes Foxpost free from 30 000 HUF, at %i HUF",
    (goodsTotalHuf) => {
      expect(price("FOXPOST", goodsTotalHuf)).toBe(0)
    }
  )

  it("between the two thresholds Foxpost is free and GLS is not: 40 000 HUF", () => {
    expect(price("FOXPOST", 40_000)).toBe(0)
    expect(price("GLS_NORMAL", 40_000)).toBe(1_990)
  })

  it("each carrier reads its own setting, not the other's", () => {
    const swapped = {
      ...settings,
      free_shipping_threshold_gls_huf: 10_000,
      free_shipping_threshold_foxpost_huf: 90_000,
    }
    const at = (role: "GLS_NORMAL" | "FOXPOST") =>
      calculateShippingPrice({ role, goodsTotalHuf: 20_000, settings: swapped })
    expect(at("GLS_NORMAL")).toBe(0)
    expect(at("FOXPOST")).toBe(1_490)
  })

  it("does not let a 450 HUF COD fee push 49,600 HUF of goods over the threshold", () => {
    const goodsTotalHuf = calculateGoodsTotal([
      { unit_price: 49_600, quantity: 1, is_tax_inclusive: true },
      {
        unit_price: 450,
        quantity: 1,
        metadata: { [ACROPORA_LINE_ITEM_KIND_METADATA_KEY]: "fee" },
      },
    ])

    expect(goodsTotalHuf).toBe(49_600)
    expect(price("GLS_NORMAL", goodsTotalHuf)).toBe(1_990)
  })

  it("keeps pickup free at every goods total", () => {
    expect(price("PICKUP", 0)).toBe(0)
    expect(price("PICKUP", 50_001)).toBe(0)
  })

  it("does not waive heavy GLS at any free-shipping threshold (the old page lists one fixed price)", () => {
    expect(price("GLS_HEAVY", 30_000)).toBe(5_990)
    expect(price("GLS_HEAVY", 50_000)).toBe(5_990)
    expect(price("GLS_HEAVY", 100_000)).toBe(5_990)
  })

  it("rejects invalid pricing inputs at the pure-domain boundary", () => {
    expect(() => price("GLS_NORMAL", -1)).toThrow(/must not be negative/)
    expect(() =>
      calculateShippingPrice({
        role: "FOXPOST",
        goodsTotalHuf: 1_000,
        settings: { ...settings, shipping_foxpost_huf: 1.5 },
      })
    ).toThrow(/whole number/)
  })
})

/*
  MPL (card 0588e52b; acrobot 71069): each service its own placeholder price, one shared threshold, both set in the Admin until
  Balázs decides. WHAT TURNS THIS RED: an MPL role priced with another role's or carrier's setting; an unset MPL price read as 0 (an
  invented free shipping) instead of refusing loudly; an unset threshold read as 0 (everything free); the threshold not applied.
*/
describe("MPL pricing from its placeholders", () => {
  const mpl: ShippingPricingSettings = {
    ...settings,
    shipping_mpl_home_huf: 2_490,
    shipping_mpl_postapont_huf: 1_890,
    shipping_mpl_locker_huf: 1_390,
    free_shipping_threshold_mpl_huf: 40_000,
  }
  const mplPrice = (role: "MPL_HOME" | "MPL_POSTAPONT" | "MPL_LOCKER", goodsTotalHuf: number, over: Partial<ShippingPricingSettings> = {}) =>
    calculateShippingPrice({ role, goodsTotalHuf, settings: { ...mpl, ...over } })

  it("each MPL service reads its own price below the threshold", () => {
    expect(mplPrice("MPL_HOME", 39_999)).toBe(2_490)
    expect(mplPrice("MPL_POSTAPONT", 39_999)).toBe(1_890)
    expect(mplPrice("MPL_LOCKER", 39_999)).toBe(1_390)
  })

  it("the MPL threshold makes all three free from it", () => {
    for (const role of ["MPL_HOME", "MPL_POSTAPONT", "MPL_LOCKER"] as const) expect(mplPrice(role, 40_000)).toBe(0)
  })

  it("an unset MPL threshold means never free, not free from 0", () => {
    expect(mplPrice("MPL_LOCKER", 1_000_000, { free_shipping_threshold_mpl_huf: null })).toBe(1_390)
    expect(mplPrice("MPL_HOME", 1_000_000, { free_shipping_threshold_mpl_huf: undefined })).toBe(2_490)
  })

  it("an unset MPL price refuses, naming its setting, and leaves GLS and Foxpost priced", () => {
    expect(() => mplPrice("MPL_POSTAPONT", 100, { shipping_mpl_postapont_huf: null })).toThrow(/shipping_mpl_postapont_huf must be configured/)
    expect(() => calculateShippingPrice({ role: "MPL_HOME", goodsTotalHuf: 100, settings })).toThrow(/shipping_mpl_home_huf must be configured/)
    expect(() => calculateShippingPrice({ role: "MPL_LOCKER", goodsTotalHuf: 100, settings })).toThrow(/shipping_mpl_locker_huf must be configured/)
    expect(calculateShippingPrice({ role: "GLS_NORMAL", goodsTotalHuf: 100, settings })).toBe(1_990)
    expect(calculateShippingPrice({ role: "FOXPOST", goodsTotalHuf: 100, settings })).toBe(1_490)
  })
})
