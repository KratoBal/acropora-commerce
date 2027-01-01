import { beforeEach, describe, expect, it, vi } from "vitest"

vi.unmock("@lib/data/husegpont")
vi.mock("@lib/config", () => ({
  BOLT_CIME: "https://bolt.test",
  BOLT_KULCS: "pk_test",
}))
const suti = vi.hoisted(() => ({
  getAuthHeaders: vi.fn(),
  getCacheTag: vi.fn(async () => "carts-1"),
  getCartId: vi.fn(),
}))
vi.mock("./cookies", () => suti)
const cache = vi.hoisted(() => ({ updateTag: vi.fn() }))
vi.mock("next/cache", () => cache)
const bolt = vi.hoisted(() => ({ boltKeres: vi.fn() }))
vi.mock("@lib/util/bolt-keres", () => bolt)

import {
  pontAllapot,
  pontBevalt,
  pontEgyenleg,
  pontLevesz,
  pontVendegnek,
} from "./husegpont"

/** WHAT TURNS IT RED: a guest's page asking for points, a fault shown as "no points" or the other way round, the wrong route or body, a cart left cached. */
const FEJ = { authorization: "Bearer x" }
beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  suti.getAuthHeaders.mockResolvedValue(FEJ)
  suti.getCartId.mockResolvedValue("cart_1")
})
const UT = "/store/carts/cart_1/loyalty-points"

describe("pontAllapot", () => {
  it("asks for this cart, signed in", async () => {
    bolt.boltKeres.mockResolvedValue({
      ok: true,
      adat: { loyalty: { balance: 5 } },
    })
    expect(await pontAllapot()).toEqual({ balance: 5 })
    expect(bolt.boltKeres.mock.calls[0]![0]).toMatchObject({
      ut: UT,
      method: "GET",
      headers: FEJ,
      kulcs: "pk_test",
    })
  })
  it("a guest, or no cart: nothing is asked", async () => {
    suti.getAuthHeaders.mockResolvedValue({})
    expect(await pontAllapot()).toBeNull()
    suti.getAuthHeaders.mockResolvedValue(FEJ)
    suti.getCartId.mockResolvedValue(undefined)
    expect(await pontAllapot()).toBeNull()
    expect(bolt.boltKeres).not.toHaveBeenCalled()
  })
  it.each([
    [409, null],
    [401, null],
    [404, null],
    [503, "hiba"],
    [undefined, "hiba"],
  ])("answer %s", async (allapot, vart) => {
    bolt.boltKeres.mockResolvedValue({ ok: false, allapot })
    expect(await pontAllapot()).toBe(vart)
  })
})

describe("pontVendegnek", () => {
  it.each([
    [401, true],
    [409, false],
    [503, false],
    [undefined, false],
  ])("answer %s", async (allapot, vart) => {
    bolt.boltKeres.mockResolvedValue({ ok: false, allapot })
    expect(await pontVendegnek()).toBe(vart)
  })
})

describe("using the points and taking them off", () => {
  it("without a number the body is empty, with one it is sent; the cart is read again", async () => {
    bolt.boltKeres.mockResolvedValue({ ok: true, adat: {} })
    expect(await pontBevalt()).toEqual({ ok: true })
    expect(await pontBevalt(2000)).toEqual({ ok: true })
    expect(await pontLevesz()).toEqual({ ok: true })
    expect(
      bolt.boltKeres.mock.calls.map(([k]) => [k.ut, k.method, k.body]),
    ).toEqual([
      [UT, "POST", {}],
      [UT, "POST", { points: 2000 }],
      [UT, "DELETE", undefined],
    ])
    expect(cache.updateTag).toHaveBeenCalledTimes(3)
  })
  it.each([
    ["loyalty_with_gift_card", "loyaltyPoints.withGiftCard"],
    ["loyalty_mixed_cart", "loyaltyPoints.mixedCart"],
    ["something_else", "loyaltyPoints.failed"],
  ])("refused: %s", async (kod, vart) => {
    bolt.boltKeres.mockResolvedValue({ ok: false, allapot: 409, kod })
    expect(await pontBevalt()).toEqual({ ok: false, kod: vart })
    expect(cache.updateTag).toHaveBeenCalledWith("carts-1")
  })
  it("a taking off that failed does not speak of using them, and an ended sign-in is told for both", async () => {
    bolt.boltKeres.mockResolvedValue({ ok: false, allapot: 500 })
    expect(await pontLevesz()).toEqual({
      ok: false,
      kod: "loyaltyPoints.removeFailed",
    })
    // what the shop sends on these two: Medusa's own check, `{"message":"Unauthorized"}`
    bolt.boltKeres.mockResolvedValue({
      ok: false,
      allapot: 401,
      uzenet: "Unauthorized",
    })
    for (const hivas of [pontLevesz, pontBevalt])
      expect(await hivas()).toEqual({
        ok: false,
        kod: "loyaltyPoints.signInAgain",
      })
  })
})

describe("pontEgyenleg", () => {
  it("the balance with the limits; a fault, and an answer without limits, are told", async () => {
    const adat = { balance: 5, redemption: { enabled: true } }
    bolt.boltKeres.mockResolvedValueOnce({ ok: true, adat })
    expect(await pontEgyenleg()).toEqual(adat)
    bolt.boltKeres.mockResolvedValueOnce({ ok: true, adat: { balance: 5 } })
    expect(await pontEgyenleg()).toBe("hiba")
    bolt.boltKeres.mockResolvedValueOnce({ ok: false, allapot: 500 })
    expect(await pontEgyenleg()).toBe("hiba")
    suti.getAuthHeaders.mockResolvedValue({})
    expect(await pontEgyenleg()).toBeNull()
  })
})
