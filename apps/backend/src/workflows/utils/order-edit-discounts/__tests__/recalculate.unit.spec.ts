import { discountsAfterEdit, type DiscountedLine, type PromotionKind } from "../recalculate"

/*
  THE ORDER'S DISCOUNT OVER ITS NEW LINES (card 8580f7f4). RED: a removed piece keeps its discount, a fixed coupon loses a removed
  line's share or exceeds what the lines cost, or a line is touched that the edit did not concern. The "as before" numbers are the
  ones measured on a local shop: 3 x 10 000 and 1 x 3 000.
*/
const promo = (value: number, type: string, allocation = "across", over: Partial<PromotionKind["application_method"]> = {}) =>
  ({ type: "standard", application_method: { type, allocation, value, ...over } }) as PromotionKind
const promotions = new Map<string, PromotionKind>([
  ["pct", promo(10, "percentage")],
  ["fix", promo(2000, "fixed")],
  ["each", promo(500, "fixed", "each", { max_quantity: 10 })],
  ["bxgy", { type: "buyget", application_method: { type: "percentage", allocation: "each", value: 100 } }],
])
const line = (id: string, quantity: number, unit_price: number, ...adjustments: [number, string][]): DiscountedLine => ({
  id,
  quantity,
  unit_price,
  adjustments: adjustments.map(([amount, promotion_id]) => ({ amount, promotion_id, code: promotion_id.toUpperCase() })),
})
const after = (...rows: [string, number, number][]) => rows.map(([id, quantity, unit_price]) => ({ id, quantity, unit_price }))
const amounts = (result: ReturnType<typeof discountsAfterEdit>) =>
  Object.fromEntries(result.map((l) => [l.id, l.adjustments.map((a) => a.amount)]))

describe("discountsAfterEdit", () => {
  const percent = [line("a", 3, 10000, [3000, "pct"]), line("b", 1, 3000, [300, "pct"])]

  it("keeps a percentage's rate on a line that lost or got pieces", () => {
    expect(amounts(discountsAfterEdit(percent, after(["a", 1, 10000]), promotions))).toEqual({ a: [1000] })
    expect(amounts(discountsAfterEdit(percent, after(["a", 4, 10000], ["b", 1, 3000]), promotions))).toEqual({ a: [4000] })
    // a new unit price keeps the rate too
    expect(amounts(discountsAfterEdit(percent, after(["a", 3, 9000], ["b", 1, 3000]), promotions))).toEqual({ a: [2700] })
  })

  it("keeps a fixed coupon's whole sum on what is left, spread by the lines' value", () => {
    const fixed = [line("a", 3, 10000, [1818, "fix"]), line("b", 1, 3000, [182, "fix"])]
    expect(amounts(discountsAfterEdit(fixed, after(["a", 3, 10000]), promotions))).toEqual({ a: [2000] })
    expect(amounts(discountsAfterEdit(fixed, after(["a", 2, 10000], ["b", 1, 3000]), promotions))).toEqual({ a: [1739], b: [261] })
  })

  it("never gives more than the lines left cost", () => {
    const fixed = [line("a", 1, 10000, [1900, "fix"]), line("b", 1, 500, [100, "fix"])]
    expect(amounts(discountsAfterEdit(fixed, after(["b", 1, 500]), promotions))).toEqual({ b: [500] })
  })

  it("counts a sum per piece by the pieces, up to the coupon's most", () => {
    const perPiece = [line("a", 15, 1000, [5000, "each"])]
    expect(discountsAfterEdit(perPiece, after(["a", 12, 1000]), promotions)).toEqual([])
    expect(amounts(discountsAfterEdit(perPiece, after(["a", 4, 1000]), promotions))).toEqual({ a: [2000] })
    expect(amounts(discountsAfterEdit([line("a", 2, 1000, [1000, "each"])], after(["a", 3, 1000]), promotions))).toEqual({ a: [1500] })
  })

  // barracuda 82242 c: a percentage limited to one piece (an admin coupon; the OS makes none) sits on that piece only
  it("keeps a percentage limited to some pieces on as many pieces as the limit allows", () => {
    const limited = new Map(promotions).set("one", promo(10, "percentage", "each", { max_quantity: 1 }))
    const three = [line("a", 3, 1000, [100, "one"])]
    expect(discountsAfterEdit(three, after(["a", 1, 1000]), limited)).toEqual([])
    expect(discountsAfterEdit(three, after(["a", 5, 1000]), limited)).toEqual([])
    expect(amounts(discountsAfterEdit(three, after(["a", 1, 900]), limited))).toEqual({ a: [90] })
  })

  // barracuda 82242 b
  it("leaves the fraction on a line the edit does not touch", () => {
    const both = [line("a", 3, 1000, [33.3, "pct"]), line("b", 2, 1000, [200, "pct"])]
    expect(amounts(discountsAfterEdit(both, after(["a", 3, 1000], ["b", 1, 1000]), promotions))).toEqual({ b: [100] })
    expect(amounts(discountsAfterEdit(both, after(["a", 3, 1000], ["b", 2, 1000]), promotions, true))).toEqual({ a: [33.3], b: [200] })
  })

  it("shares a line's pieces for a buy-get reward and for a coupon that can no longer be read", () => {
    for (const id of ["bxgy", "gone"])
      expect(amounts(discountsAfterEdit([line("a", 2, 1000, [1000, id])], after(["a", 1, 1000]), promotions))).toEqual({ a: [500] })
  })

  it("keeps two coupons apart, the rate first", () => {
    const both = [line("a", 2, 1000, [200, "pct"], [1500, "fix"])]
    expect(amounts(discountsAfterEdit(both, after(["a", 1, 1000]), promotions))).toEqual({ a: [100, 900] })
  })

  it("touches nothing when no discounted line changed: a new line gets none", () => {
    expect(discountsAfterEdit(percent, after(["a", 3, 10000], ["b", 1, 3000], ["new", 2, 5000]), promotions)).toEqual([])
    const beside = [line("a", 3, 10000, [3000, "pct"]), line("plain", 2, 100)]
    expect(discountsAfterEdit(beside, after(["a", 3, 10000]), promotions)).toEqual([])
  })

  // an edit changed back after a refused confirm: the earlier answer on it must be overwritten
  it("answers every discounted line when asked to rewrite", () => {
    expect(amounts(discountsAfterEdit(percent, after(["a", 3, 10000], ["b", 1, 3000]), promotions, true))).toEqual({ a: [3000], b: [300] })
  })

  it("answers whole new lists with the line's id and the coupon's own fields", () => {
    expect(discountsAfterEdit(percent, after(["a", 1, 10000], ["b", 1, 3000]), promotions)).toEqual([
      { id: "a", adjustments: [{ item_id: "a", amount: 1000, promotion_id: "pct", code: "PCT" }] },
    ])
  })
})
