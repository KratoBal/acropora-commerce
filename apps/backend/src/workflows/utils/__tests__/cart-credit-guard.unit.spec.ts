let splitLines: string[] = []
const asked = jest.fn()
jest.mock("../resolve-cart-shipping-class", () => ({
  resolveCartShippingClass: async (cart: unknown) => {
    asked(cart)
    return { split_line_ids: splitLines }
  },
}))

import { refuseCreditOnMixedCart, refusePointsWithoutBalance } from "../cart-credit-guard"

/**
 * THE TWO CHECKS BEFORE A CART IS SPLIT OR A CARD IS HELD. What must fail: a mixed cart with points or a gift card going on; the answer without
 * its code (the storefront finds the customer's sentence by it); a cart with neither, or one that is not mixed, stopped; points the customer has
 * spent since going on to the card; points this very cart has already taken stopping its own second try.
 */
const gift = { id: "cl_g", amount: 5_000, reference: "gift_card", reference_id: "gc_1", metadata: {} }
const points = (n: number) => ({ id: "cl_p", amount: n, reference: "loyalty_points", reference_id: "cus_1", metadata: { points: n } })
const item = { id: "item_1", variant_id: "v1", requires_shipping: true }

const scope = (credit_lines: unknown[] | null, ledger: { balance?: number; taken?: { reference: string }[] } = {}) => {
  const listLoyaltyEntries = jest.fn(async ({ customer_id, reference }: { customer_id: string; reference: string }) =>
    customer_id === "cus_1" ? (ledger.taken ?? []).filter((row) => row.reference === reference) : [],
  )
  return {
    resolve: (key: string) =>
      key === "query"
        ? {
            graph: async ({ filters }: { filters: { id: string } }) => ({
              data: credit_lines && filters.id === "cart_1" ? [{ id: "cart_1", credit_lines, items: [item] }] : [],
            }),
          }
        : { listLoyaltyEntries, balanceOf: async (id: string) => (id === "cus_1" ? (ledger.balance ?? 0) : 0) },
  } as never
}
const outcome = (run: Promise<void>) => run.then(() => "goes on", (error: Error) => error.message)

beforeEach(() => {
  splitLines = []
  asked.mockClear()
})

describe("refuseCreditOnMixedCart", () => {
  it.each([
    ["points for a part", [points(5_000)], /^loyalty_mixed_cart: /],
    ["a gift card", [gift], /^gift_card_mixed_cart: /],
    ["both", [points(5_000), gift], /^gift_card_mixed_cart: /],
  ])("a mixed cart with %s is refused with its code", async (_name, lines, message) => {
    splitLines = ["item_1"]
    expect(await outcome(refuseCreditOnMixedCart(scope(lines), "cart_1"))).toMatch(message)
    // the class is worked out from the cart's own lines
    expect(asked.mock.calls[0]![0]).toMatchObject({ items: [item] })
  })

  it("a cart that is not mixed goes on with either", async () => {
    expect(await outcome(refuseCreditOnMixedCart(scope([points(5_000)]), "cart_1"))).toBe("goes on")
    expect(await outcome(refuseCreditOnMixedCart(scope([gift]), "cart_1"))).toBe("goes on")
  })

  it("a mixed cart without them goes on, and the class is not even asked", async () => {
    splitLines = ["item_1"]
    expect(await outcome(refuseCreditOnMixedCart(scope([]), "cart_1"))).toBe("goes on")
    expect(await outcome(refuseCreditOnMixedCart(scope(null), "cart_1"))).toBe("goes on")
    expect(asked).not.toHaveBeenCalled()
  })
})

describe("refusePointsWithoutBalance", () => {
  const run = (ledger: Parameters<typeof scope>[1], lines: unknown[] = [points(5_000)]) =>
    outcome(refusePointsWithoutBalance(scope(lines, ledger), "cart_1"))

  it("points the customer no longer has stop here, with the code", async () => {
    expect(await run({ balance: 4_999 })).toMatch(/^loyalty_points_refused: Nincs elég/)
  })
  it("exactly enough goes on, and so does a cart without points", async () => {
    expect(await run({ balance: 5_000 })).toBe("goes on")
    expect(await run({ balance: 0 }, [gift])).toBe("goes on")
  })
  it("this cart's placing ending between the two reads does not stop it", async () => {
    let placed = false
    const ledger = {
      balanceOf: async () => {
        const before = placed ? 0 : 5_000
        placed = true
        return before
      },
      listLoyaltyEntries: async () => {
        const before = placed ? [{ reference: "redeem:cart_1" }] : []
        placed = true
        return before
      },
    }
    const query = { graph: async () => ({ data: [{ id: "cart_1", credit_lines: [points(5_000)], items: [item] }] }) }
    const container = { resolve: (key: string) => (key === "query" ? query : ledger) } as never
    expect(await outcome(refusePointsWithoutBalance(container, "cart_1"))).toBe("goes on")
  })
  it("what this cart has already taken is not asked for again; another cart's is no excuse", async () => {
    expect(await run({ balance: 0, taken: [{ reference: "redeem:cart_1" }] })).toBe("goes on")
    expect(await run({ balance: 0, taken: [{ reference: "redeem:cart_2" }] })).toMatch(/^loyalty_points_refused: /)
  })
})
