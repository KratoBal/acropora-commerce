import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({
  client: { fetch: vi.fn() },
  store: { payment: { initiatePaymentSession: vi.fn() } },
}))
vi.mock("@lib/config", () => ({ sdk }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
const sutik = vi.hoisted(() => ({ set: vi.fn() }))
vi.mock("./cookies", () => ({
  setPenztarUzenet: sutik.set,
  removePenztarUzenet: vi.fn(),
  getAuthHeaders: vi.fn(async () => ({})),
  getCacheOptions: vi.fn(async () => ({})),
  getCacheTag: vi.fn(async () => "tag"),
  getCartId: vi.fn(async () => "cart_1"),
  removeCartId: vi.fn(),
  setCartId: vi.fn(),
}))
vi.mock("./regions", () => ({ getRegion: vi.fn() }))
vi.mock("next/cache", () => ({ updateTag: vi.fn() }))

import { HttpTypes } from "@medusajs/types"

import { initiatePaymentSession, placeOrder } from "./cart"
import { valasszKartyatVegyesKosarra } from "./stripe"

const kosar = { id: "cart_1" } as HttpTypes.StoreCart
const utak = () => sdk.client.fetch.mock.calls.map(([ut]) => String(ut))
const valasz = (masolat: Record<string, unknown>) =>
  sdk.client.fetch.mockImplementation(async (ut: string) => {
    const vege = ut.split("/").pop()!
    const v = masolat[vege] ?? { cart: { id: "cart_1" } }
    if (v instanceof Error) throw v
    return v
  })

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}))
afterEach(() => vi.clearAllMocks())

/**
 * BANKRÓL VISSZA, MAJD MÁS FIZETÉSI MÓD (t-20261226-vegyes-vissza, mérve a teszt bolton: az élő állat a bolti kosáron maradt, a
 * rendelés nélküle ment le). MI PIROSÍT: ha a módváltás előtt nincs visszarendezés; ha a vevő nem tudja meg, hogy a tételek
 * visszakerültek; ha egy elbukott visszarendezés után mégis indul munkamenet.
 */
describe("a közös fizetés bontása visszarendeződik a módváltásnál", () => {
  const inditas = () => sdk.store.payment.initiatePaymentSession

  it("visszarendez, mielőtt munkamenetet indít, és megmondja, hogy a tételek visszakerültek", async () => {
    valasz({ "stripe-rejoin": { rejoined: true } })

    expect(
      await initiatePaymentSession(kosar, { provider_id: "pp_acropora_cod" }),
    ).toEqual({ ok: true })

    expect(utak()).toContain("/store/carts/cart_1/stripe-rejoin")
    expect(sdk.client.fetch.mock.invocationCallOrder[0]).toBeLessThan(
      inditas().mock.invocationCallOrder[0]!,
    )
    expect(sutik.set).toHaveBeenCalledWith("cart_1", "visszakerult")
  })

  it("nem bontott kosárnál nincs mondat", async () => {
    valasz({ "stripe-rejoin": { rejoined: false } })

    await initiatePaymentSession(kosar, { provider_id: "pp_acropora_cod" })

    expect(sutik.set).not.toHaveBeenCalled()
    expect(inditas()).toHaveBeenCalledTimes(1)
  })

  it("ha a visszarendezés elbukik, nem indul munkamenet", async () => {
    valasz({ "stripe-rejoin": new Error("500") })

    expect(
      await initiatePaymentSession(kosar, { provider_id: "pp_acropora_cod" }),
    ).toMatchObject({ ok: false })

    expect(inditas()).not.toHaveBeenCalled()
  })

  it("újra kártyát választva a `card-choose` válasza szól", async () => {
    valasz({ "card-choose": { ok: true, rejoined: true } })
    expect(await valasszKartyatVegyesKosarra("cart_1")).toEqual({ ok: true })
    expect(sutik.set).toHaveBeenCalledWith("cart_1", "visszakerult")

    sutik.set.mockClear()
    valasz({ "card-choose": { ok: true, rejoined: false } })
    await valasszKartyatVegyesKosarra("cart_1")
    expect(sutik.set).not.toHaveBeenCalled()
  })

  it("`pickup_lines_back` a leadásnál: nincs rendelés, semmit nem old fel, és a mondat a lapon marad", async () => {
    valasz({ "complete-split": new Error("pickup_lines_back: nothing placed") })

    expect(await placeOrder("cart_1", "hu")).toMatchObject({
      ok: false,
      kod: "checkoutPayment.pickupLinesBack",
    })

    expect(sutik.set).toHaveBeenCalledWith("cart_1", "visszakerult")
    expect(utak()).not.toContain("/store/carts/cart_1/stripe-rejoin")
  })
})
