import { afterEach, describe, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({
  store: {
    cart: {
      updateLineItem: vi.fn(async () => ({})),
      deleteLineItem: vi.fn(async () => ({})),
    },
  },
}))
vi.mock("@lib/config", () => ({ sdk }))
const suti = vi.hoisted(() => ({
  fajta: null as string | null,
  remove: vi.fn(),
}))
vi.mock("./cookies", () => ({
  getPenztarUzenet: vi.fn(async () => suti.fajta),
  removePenztarUzenet: suti.remove,
  getAuthHeaders: vi.fn(async () => ({})),
  getCacheOptions: vi.fn(async () => ({})),
  getCacheTag: vi.fn(async () => "tag"),
  getCartId: vi.fn(async () => "cart_1"),
  removeCartId: vi.fn(),
  setCartId: vi.fn(),
}))
vi.mock("./regions", () => ({ getRegion: vi.fn() }))
vi.mock("next/cache", () => ({ updateTag: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))

import { deleteLineItem, updateLineItem } from "./cart"

afterEach(() => {
  vi.clearAllMocks()
  suti.fajta = null
})

/**
 * THE SHORTAGE SENTENCE ASKS FOR A SMALLER QUANTITY (6f5b8911): once the cart changes it no longer holds. What must fail: the
 * sentence outliving the change; any other sentence (about the card) removed by it.
 */
describe("a kosár módosítása és a készlet-mondat", () => {
  it.each([
    ["mennyiség", () => updateLineItem({ lineId: "li_1", quantity: 1 })],
    ["törlés", () => deleteLineItem("li_1")],
  ])("%s: a készlet-mondat lekerül, a többi marad", async (_nev, muvelet) => {
    suti.fajta = "elengedveKeves"
    await muvelet()
    expect(suti.remove).toHaveBeenCalledTimes(1)

    suti.remove.mockClear()
    suti.fajta = "sikertelen"
    await muvelet()
    suti.fajta = null
    await muvelet()
    expect(suti.remove).not.toHaveBeenCalled()
  })
})
