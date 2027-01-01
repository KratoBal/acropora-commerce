// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const m = vi.hoisted(() => ({
  cookies: new Map<string, string>(),
  sdk: { client: { fetch: vi.fn() } },
}))
vi.mock("server-only", () => ({}))
vi.mock("@lib/config", () => ({ sdk: m.sdk }))
vi.mock("next/cache", () => ({ updateTag: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      m.cookies.has(name) ? { value: m.cookies.get(name) } : undefined,
    set: (name: string, value: string) => m.cookies.set(name, value),
  }),
}))

import { getCartId, setAuthToken } from "./cookies"
import { retrieveCustomer } from "./customer"

const tokenOf = (claims: object) =>
  `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`
const ANNA = tokenOf({ actor_id: "cus_anna", iat: 1 })
const ANNA_AGAIN = tokenOf({ actor_id: "cus_anna", iat: 2 })
const BELA = tokenOf({ actor_id: "cus_bela", iat: 3 })

beforeEach(() => m.cookies.clear())
afterEach(() => vi.clearAllMocks())

describe("a sign-in that ended somewhere else", () => {
  it("the customer is read anew every time, so an earlier answer never keeps the account open", async () => {
    m.cookies.set("_medusa_jwt", ANNA)
    m.sdk.client.fetch.mockResolvedValueOnce({ customer: { id: "cus_anna" } })
    expect(await retrieveCustomer()).toEqual({ id: "cus_anna" })
    m.sdk.client.fetch.mockRejectedValueOnce(new Error("401"))
    expect(await retrieveCustomer()).toBeNull()

    for (const [path, options] of m.sdk.client.fetch.mock.calls) {
      expect(path).toBe("/store/customers/me")
      expect(options.cache).toBe("no-store")
      expect(options.next).toBeUndefined()
      expect(options.headers).toEqual({ authorization: `Bearer ${ANNA}` })
    }
  })

  it("a visitor without a sign-in asks nothing", async () => {
    expect(await retrieveCustomer()).toBeNull()
    expect(m.sdk.client.fetch).not.toHaveBeenCalled()
  })
})

describe("the cart at a new sign-in", () => {
  it.each([
    ["the same customer again keeps it", ANNA, ANNA_AGAIN, "cart_1"],
    ["another customer starts without it", ANNA, BELA, ""],
    ["a visitor's goes with the sign-in", null, BELA, "cart_1"],
    ["an unreadable earlier token says nothing", "x", BELA, "cart_1"],
  ])("%s", async (_name, before, next, cart) => {
    if (before) m.cookies.set("_medusa_jwt", before)
    m.cookies.set("_medusa_cart_id", "cart_1")

    await setAuthToken(next)

    expect((await getCartId()) ?? "").toBe(cart)
    expect(m.cookies.get("_medusa_jwt")).toBe(next)
  })
})
