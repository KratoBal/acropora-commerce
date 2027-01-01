import { afterEach, describe, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({
  client: { fetch: vi.fn() },
  store: { cart: { update: vi.fn() } },
}))
vi.mock("@lib/config", () => ({ sdk }))
vi.mock("./cookies", () => ({
  getAuthHeaders: vi.fn(async () => ({ authorization: "Bearer x" })),
  getCacheOptions: vi.fn(async () => ({})),
  getCacheTag: vi.fn(async () => "carts"),
  getCartId: vi.fn(async () => "cart_1"),
  removeCartId: vi.fn(),
  setCartId: vi.fn(),
}))
vi.mock("./regions", () => ({ getRegion: vi.fn() }))
vi.mock("next/cache", () => ({ updateTag: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
const fejlec = vi.hoisted(() => ({ ip: null as string | null }))
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => ({
    get: (nev: string) => (nev === "x-real-ip" ? fejlec.ip : null),
  })),
}))

import { applyPromotions } from "./cart"

afterEach(() => {
  vi.clearAllMocks()
  fejlec.ip = null
})

/** MI PIROSÍT: a látogató kulcsa nem megy a boltnak (a bolt minden vendéget a kirakat címén számolna), vagy maga a cím megy. */
describe("applyPromotions: a látogató kulcsa", () => {
  it("a látogató címének lenyomata megy, a cím nem", async () => {
    fejlec.ip = "203.0.113.7"
    sdk.store.cart.update.mockResolvedValueOnce({ cart: { promotions: [] } })
    await applyPromotions(["A"])
    const kuldott = sdk.store.cart.update.mock.calls[0]![3] as Record<
      string,
      string
    >
    expect(kuldott["x-acropora-visitor"]).toMatch(/^[a-f0-9]{32}$/)
    expect(JSON.stringify(kuldott)).not.toContain("203.0.113.7")
  })

  it("egy IPv6 /64 két címe ugyanazt a lenyomatot küldi, egy másik /64 mást", async () => {
    const lenyomat = async (ip: string) => {
      fejlec.ip = ip
      sdk.store.cart.update.mockResolvedValueOnce({ cart: { promotions: [] } })
      await applyPromotions(["A"])
      const hivas = sdk.store.cart.update.mock.calls.at(-1)!
      return (hivas[3] as Record<string, string>)["x-acropora-visitor"]
    }

    const elso = await lenyomat("2001:db8:1:2::1")
    expect(elso).toMatch(/^[a-f0-9]{32}$/)
    expect(await lenyomat("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe(elso)
    expect(await lenyomat("2001:db8:1:3::1")).not.toBe(elso)
  })
})

/**
 * A KOSÁRON MARADT KÓDOK A SZERVER VÁLASZÁBÓL (card 2cc0fb18, 4/4). A Medusa a nem alkalmazható kupont hiba nélkül eldobja,
 * ezért a vevő csak ebből tudja meg, hogy a kódja nem maradt a kosáron. MI PIROSÍT: a kérés nem kéri a kosár promócióit
 * (a válasz nem hozza őket, a hívó nem tud semmit mondani); a válasz kódjai helyett más kerül az `elfogadva`-ba; a nem
 * kódos (automatikus) promóció kódként jelenik meg; a hiányzó promóciós lista `elfogadva: []`-nek látszik (a hívó azt hinné,
 * hogy minden kód elesett).
 */
describe("applyPromotions: a kosáron maradt kódok", () => {
  it("a promóciókat is kéri, és az elfogadott kódokat visszaadja", async () => {
    sdk.store.cart.update.mockResolvedValueOnce({
      cart: {
        promotions: [{ code: "TESZT-FOX" }, { id: "auto" }, { code: "B" }],
      },
    })
    const eredmeny = await applyPromotions(["TESZT-FOX", "B"])
    expect(sdk.store.cart.update).toHaveBeenCalledWith(
      "cart_1",
      { promo_codes: ["TESZT-FOX", "B"] },
      { fields: "id,*promotions" },
      { authorization: "Bearer x" },
    )
    expect(eredmeny).toEqual({ ok: true, elfogadva: ["TESZT-FOX", "B"] })
  })

  it("üres promóciós lista: üres elfogadott lista (a kód elesett)", async () => {
    sdk.store.cart.update.mockResolvedValueOnce({ cart: { promotions: [] } })
    expect(await applyPromotions(["TESZT-FOX"])).toEqual({
      ok: true,
      elfogadva: [],
    })
  })

  it("ha a válasz nem hozza a promóciókat, az elfogadott lista hiányzik, nem üres", async () => {
    sdk.store.cart.update.mockResolvedValueOnce({ cart: { id: "cart_1" } })
    expect(await applyPromotions(["TESZT-FOX"])).toEqual({ ok: true })
  })
})
