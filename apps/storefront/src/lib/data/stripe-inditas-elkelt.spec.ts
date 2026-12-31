import { afterEach, describe, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({ client: { fetch: vi.fn() } }))
vi.mock("@lib/config", () => ({ sdk }))
vi.mock("next/cache", () => ({ updateTag: vi.fn() }))
vi.mock("./cookies", () => ({
  getAuthHeaders: vi.fn(async () => ({})),
  getCacheTag: vi.fn(async () => "tag"),
  setPenztarUzenet: vi.fn(),
}))

import { updateTag } from "next/cache"
import { setPenztarUzenet } from "./cookies"
import { inditsStripeKozosFizetest } from "./stripe"

afterEach(() => vi.clearAllMocks())

/**
 * A REFUSED CARD START HANDS THE SOLD PIECES TO THE BUTTON (6f5b8911), which sends the buyer to the cart. What must fail:
 * the pieces lost on the way (the buyer would read a general sentence); pieces invented for any other refusal.
 */
describe("a kártyás fizetés indításának elutasítása", () => {
  it("az elkelt darabot a gomb megkapja", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    sdk.client.fetch.mockRejectedValue(
      new Error(
        'unique_piece_sold:[{"title":"Egyedi korall","handle":"egyedi-korall"}]',
      ),
    )

    expect(await inditsStripeKozosFizetest("cart_1", 4950)).toMatchObject({
      ok: false,
      elkelt: [{ title: "Egyedi korall", handle: "egyedi-korall" }],
    })
  })

  it("kevés készletnél nincs elkelt darab, a mondat nevezi meg a terméket", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    sdk.client.fetch.mockRejectedValue(
      new Error('not_enough_stock:[{"title":"Reef só 5 kg"}]'),
    )

    const eredmeny = await inditsStripeKozosFizetest("cart_1", 4950)

    expect(eredmeny).toMatchObject({
      ok: false,
      parameterek: { title: "Reef só 5 kg" },
    })
    expect(eredmeny).not.toHaveProperty("elkelt")
  })
})

/**
 * THE TOTAL THE PAGE SHOWED GOES WITH THE CARD START (6007ea6d). What must fail: the total left at home; a page of an earlier release,
 * which has none, reaching the shop; a stopped customer left with the old total, without the sentence, or with half of a split cart.
 */
describe("a látott végösszeg", () => {
  const ut = (vege: string) =>
    sdk.client.fetch.mock.calls.filter(([cim]) => String(cim).endsWith(vege))

  it("a kéréssel megy, a nulla is", async () => {
    sdk.client.fetch.mockResolvedValue({ client_secret: "titok" })
    expect(await inditsStripeKozosFizetest("cart_1", 59980)).toEqual({
      ok: true,
      titok: "titok",
    })
    await inditsStripeKozosFizetest("cart_1", 0)
    expect(ut("/stripe-start").map(([, o]) => o.body)).toEqual([
      { seen_total: 59980 },
      { seen_total: 0 },
    ])
  })

  it("összeg nélkül (nyitva maradt régi lap) a bolthoz sem nyúl, és frissítést kér", async () => {
    const regi = inditsStripeKozosFizetest as unknown as (
      id: string,
    ) => ReturnType<typeof inditsStripeKozosFizetest>
    expect(await regi("cart_1")).toMatchObject({
      ok: false,
      kod: "checkoutPayment.errStalePage",
    })
    expect(sdk.client.fetch).not.toHaveBeenCalled()
  })

  it("eltérésnél a kosár egésze visszaáll, a mondat a lap tetejére is kikerül, és a lap frissül", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    sdk.client.fetch.mockImplementation(async (cim: string) => {
      if (cim.endsWith("/stripe-start"))
        throw new Error("cart_price_changed: the page showed 59980")
      return { rejoined: true }
    })
    expect(await inditsStripeKozosFizetest("cart_1", 59980)).toMatchObject({
      ok: false,
      kod: "checkoutPayment.errPriceChanged",
    })
    expect(ut("/stripe-rejoin")).toHaveLength(1)
    expect(setPenztarUzenet).toHaveBeenCalledWith("cart_1", "arValtozott")
    expect(updateTag).toHaveBeenCalledWith("tag")
  })

  it("más elutasításnál a kosarat nem rendezi vissza, és üzenetet nem hagy", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    sdk.client.fetch.mockRejectedValue(new Error("más"))
    await inditsStripeKozosFizetest("cart_1", 59980)
    expect(ut("/stripe-rejoin")).toHaveLength(0)
    expect(setPenztarUzenet).not.toHaveBeenCalled()
  })
})
