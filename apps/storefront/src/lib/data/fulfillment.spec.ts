import { beforeEach, describe, expect, it, vi } from "vitest"

const fetchMock = vi.hoisted(() => vi.fn())
vi.mock("@lib/config", () => ({ sdk: { client: { fetch: fetchMock } } }))
vi.mock("./cookies", () => ({
  getAuthHeaders: async () => ({ authorization: "Bearer teszt" }),
  getCacheOptions: async () => ({ tags: ["fulfillment-1"] }),
}))

import { listCartShippingMethods } from "./fulfillment"

beforeEach(() => {
  fetchMock.mockReset()
})

/**
 * WHAT TURNS IT RED: the delivery methods come from the cache again. A colleague who corrects a telephone order's cart changes what may be
 * chosen, and the customer's page would go on offering the old ones (measured on the test shop, 2027-01-02).
 */
describe("listCartShippingMethods", () => {
  it("asks the shop each time, for this cart", async () => {
    fetchMock.mockResolvedValue({ shipping_options: [{ id: "so_1" }] })
    expect(await listCartShippingMethods("cart_1")).toEqual([{ id: "so_1" }])
    const [path, init] = fetchMock.mock.calls[0]
    expect(path).toBe("/store/shipping-options")
    expect(init.query).toEqual({ cart_id: "cart_1" })
    expect(init.cache).toBe("no-store")
    expect(init).not.toHaveProperty("next")
  })

  it("the shop does not answer: null, nothing is claimed", async () => {
    fetchMock.mockRejectedValue(new Error("down"))
    expect(await listCartShippingMethods("cart_1")).toBeNull()
  })
})
