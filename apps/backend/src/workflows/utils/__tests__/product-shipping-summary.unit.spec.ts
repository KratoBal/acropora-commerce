import { productShippingLines } from "../product-shipping-summary"
import { calculateShippingPrice, freeShippingThresholdOf } from "../shipping-pricing"
import type { ShippingOptionRole } from "../shipping-eligibility"

const settings = {
  shipping_gls_normal_huf: 3500,
  shipping_gls_heavy_huf: 4500,
  shipping_foxpost_huf: 1150,
  free_shipping_threshold_gls_huf: 50000,
  free_shipping_threshold_foxpost_huf: 30000,
  shipping_mpl_home_huf: null,
  shipping_mpl_postapont_huf: null,
  shipping_mpl_locker_huf: null,
  free_shipping_threshold_mpl_huf: null,
} as never

const bound = (...roles: ShippingOptionRole[]) => new Set(roles)
const MIND = bound("PICKUP", "GLS_NORMAL", "GLS_HEAVY", "FOXPOST")

/**
 * A TERMEKOLDAL SZALLITASI SORA (eedb3e4e). MI PIROSIT: ha a dij vagy a hatar masolt szam lenne (a kassza fuggvenyevel egyeznie kell,
 * minden osztalyra es szerepre); ha a nehez aru Foxpostot vagy ingyenes hatart kapna; ha a normal aru nehez futarat kapna; ha a bolti atvetel
 * a sorba kerulne; ha a kotetlen (meg nem letezo) MPL vagy a beallitatlan arra vitorlazna; ha a csak bolti atvetelu aru bármit kapna.
 */
describe("productShippingLines", () => {
  it("a normal product: Foxpost and GLS with the checkout's fee and free threshold", () => {
    expect(productShippingLines("NORMAL", settings, MIND)).toEqual([
      { role: "GLS_NORMAL", amount_huf: 3500, free_from_huf: 50000 },
      { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
    ])
  })

  it("every number comes from the checkout's own functions (no second copy)", () => {
    for (const line of productShippingLines("NORMAL", settings, MIND)) {
      expect(line.amount_huf).toBe(
        calculateShippingPrice({ role: line.role, goodsTotalHuf: 0, settings })
      )
      expect(line.free_from_huf).toBe(freeShippingThresholdOf(line.role, settings))
    }
  })

  it("a heavy product: only the heavy carrier, never free", () => {
    expect(productShippingLines("HEAVY", settings, MIND)).toEqual([
      { role: "GLS_HEAVY", amount_huf: 4500, free_from_huf: null },
    ])
  })

  it("no Foxpost when the class forbids it", () => {
    expect(
      productShippingLines("NO_FOXPOST", settings, MIND).map((l) => l.role)
    ).toEqual(["GLS_NORMAL"])
  })

  it("a pickup-only product has no shipping line, and pickup itself is never a line", () => {
    expect(productShippingLines("PICKUP_ONLY", settings, MIND)).toEqual([])
    expect(
      productShippingLines("NORMAL", settings, MIND).some((l) => l.role === "PICKUP")
    ).toBe(false)
  })

  it("a role that is not bound in this environment is left out", () => {
    expect(
      productShippingLines("NORMAL", settings, bound("PICKUP", "GLS_NORMAL")).map(
        (l) => l.role
      )
    ).toEqual(["GLS_NORMAL"])
  })

  it("a bound MPL role without a configured price is left out, not a failure", () => {
    expect(
      productShippingLines(
        "NORMAL",
        settings,
        bound("GLS_NORMAL", "MPL_HOME")
      ).map((l) => l.role)
    ).toEqual(["GLS_NORMAL"])
  })
})
