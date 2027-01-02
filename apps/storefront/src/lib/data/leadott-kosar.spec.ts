import { afterEach, describe, expect, it, vi } from "vitest"

const most = vi.hoisted(() => ({
  suti: undefined as string | undefined,
  completed_at: null as string | null,
  fetch: vi.fn(),
}))
vi.mock("@lib/config", () => ({ sdk: { client: { fetch: most.fetch } } }))
vi.mock("@lib/data/cookies", () => ({
  getAuthHeaders: vi.fn(async () => ({})),
  getCartId: vi.fn(async () => most.suti),
}))

import { sajatKosarLeadva } from "./leadott-kosar"

afterEach(() => vi.clearAllMocks())

/** Only the cookie's cart is asked about, and only a completed one counts. */
describe("is the browser's own cart already an order", () => {
  it("asks nothing without a cart cookie", async () => {
    most.suti = undefined
    expect(await sajatKosarLeadva()).toBe(false)
    expect(most.fetch).not.toHaveBeenCalled()
  })

  it("reads the cookie's cart, uncached", async () => {
    most.suti = "cart_own"
    most.fetch.mockResolvedValue({
      cart: { completed_at: "2027-01-02T00:55:27Z" },
    })
    expect(await sajatKosarLeadva()).toBe(true)
    expect(most.fetch).toHaveBeenCalledWith(
      "/store/carts/cart_own",
      expect.objectContaining({ cache: "no-store" }),
    )
  })

  it("an open cart, or a read that fails, is not one", async () => {
    most.suti = "cart_own"
    most.fetch.mockResolvedValue({ cart: { completed_at: null } })
    expect(await sajatKosarLeadva()).toBe(false)
    most.fetch.mockRejectedValue(new Error("down"))
    expect(await sajatKosarLeadva()).toBe(false)
  })
})
