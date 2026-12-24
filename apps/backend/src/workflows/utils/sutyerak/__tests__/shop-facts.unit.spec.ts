import { shopFacts } from "../shop-facts"

/** WHAT TURNS THIS RED: a fee that is not the checkout's, a fee that nobody set told as a number, or one missing fee that takes the opening hours with it. */
const service = (rows: Record<string, number>) => ({
  listCommerceSettings: async ({ key }: { key: string }) => (key in rows ? [{ key, value: String(rows[key]) }] : []),
})
const FEES = { shipping_gls_normal_huf: 3500, shipping_gls_heavy_huf: 4500, shipping_foxpost_huf: 1150, cash_on_delivery_fee_huf: 1450 }
const BOUND = new Set(["PICKUP", "GLS_NORMAL", "GLS_HEAVY", "FOXPOST"] as const)

describe("the shop's facts for the AI", () => {
  it("the fees and the free limits are the settings', the heavy one is never free, and the contact is the footer's", async () => {
    const facts = await shopFacts(service(FEES), BOUND)
    expect(facts.shipping).toEqual([
      { name: "GLS házhozszállítás vagy csomagpont", feeHuf: 3500, freeFromHuf: 50000 },
      { name: "Foxpost csomagpont", feeHuf: 1150, freeFromHuf: 30000 },
      expect.objectContaining({ name: "GLS nehézáru szállítás", feeHuf: 4500, freeFromHuf: null }),
    ])
    expect(facts.notes.join(" ")).toContain("1 450 Ft kezelési díj")
    expect(facts.openingHours[0]).toBe("Kedd-Péntek 10-18")
    expect(facts.address).toContain("1106 Budapest")
  })

  it("a fee nobody set is left out, the rest is told", async () => {
    const facts = await shopFacts(service({ shipping_gls_normal_huf: 3500 }), BOUND)
    expect("shipping" in facts).toBe(false)
    expect(facts.openingHours).toHaveLength(3)
  })

  it("a delivery this shop does not offer is not told", async () => {
    const facts = await shopFacts(service({ ...FEES, shipping_mpl_home_huf: 2000 }), new Set(["FOXPOST"] as const))
    expect(facts.shipping?.map((way) => way.name)).toEqual(["Foxpost csomagpont"])
  })
})
