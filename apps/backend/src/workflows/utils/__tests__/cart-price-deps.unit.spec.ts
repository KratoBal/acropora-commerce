const run = jest.fn(async () => ({}))

jest.mock("@medusajs/medusa/core-flows", () => ({
  refreshCartItemsWorkflow: jest.fn(() => ({ run })),
}))

import { cartPriceDeps } from "../cart-price-guard"

/**
 * THE REFRESH THAT RE-PRICES (measured on the test shop 2026-12-21, after #1189 was deployed). What must fail: the cart refresh called
 * WITHOUT `force_refresh: true`: Medusa then fits taxes and shipping and leaves the line prices as they were, so an expired sale's price
 * went through the guard unchanged (stripe-start answered 200 with the line still at 3 000 while the variant cost 5 100). The unit tests of
 * the guard use fake dependencies and could not see it; this one holds the real dependency's call.
 */
describe("the guard's real refresh", () => {
  it("runs Medusa's cart refresh for the cart WITH force_refresh, the branch that recalculates the line prices", async () => {
    const container = {} as never

    await cartPriceDeps(container).refresh("cart_1")

    expect(run).toHaveBeenCalledTimes(1)
    expect(run).toHaveBeenCalledWith({ input: { cart_id: "cart_1", force_refresh: true } })
  })
})
