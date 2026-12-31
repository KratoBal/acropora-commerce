import { afterEach, describe, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({ client: { fetch: vi.fn() } }))
vi.mock("@lib/config", () => ({ sdk }))
vi.mock("next/cache", () => ({ updateTag: vi.fn() }))
vi.mock("./cookies", () => ({
  getAuthHeaders: vi.fn(async () => ({})),
  getCacheTag: vi.fn(async () => "tag"),
  setPenztarUzenet: vi.fn(),
}))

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

    expect(await inditsStripeKozosFizetest("cart_1")).toMatchObject({
      ok: false,
      elkelt: [{ title: "Egyedi korall", handle: "egyedi-korall" }],
    })
  })

  it("kevés készletnél nincs elkelt darab, a mondat nevezi meg a terméket", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    sdk.client.fetch.mockRejectedValue(
      new Error('not_enough_stock:[{"title":"Reef só 5 kg"}]'),
    )

    const eredmeny = await inditsStripeKozosFizetest("cart_1")

    expect(eredmeny).toMatchObject({
      ok: false,
      parameterek: { title: "Reef só 5 kg" },
    })
    expect(eredmeny).not.toHaveProperty("elkelt")
  })
})
