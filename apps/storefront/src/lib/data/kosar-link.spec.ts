import { beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({
  valasz: null as unknown,
  keresek: [] as { ut: string; body: unknown }[],
  suti: vi.fn(),
  mostani: undefined as string | undefined,
  kosar: null as unknown,
}))
vi.mock("@lib/config", () => ({
  BOLT_CIME: "https://bolt.example.com",
  BOLT_KULCS: "pk_kitalalt",
}))
vi.mock("@lib/util/bolt-keres", () => ({
  boltKeres: vi.fn(async (keres: { ut: string; body: unknown }) => {
    adat.keresek.push(keres)
    return adat.valasz
  }),
}))
vi.mock("./cookies", () => ({
  setCartId: adat.suti,
  getCartId: vi.fn(async () => adat.mostani),
  getCacheTag: vi.fn(async () => "carts-x"),
}))
vi.mock("./cart", () => ({ retrieveCart: vi.fn(async () => adat.kosar) }))
vi.mock("next/cache", () => ({ updateTag: vi.fn() }))

import { kosarLinkMegnyitas } from "./kosar-link"

beforeEach(() => {
  adat.keresek = []
  adat.suti.mockReset()
  adat.mostani = undefined
  adat.kosar = null
})

describe("telefonos kosár megnyitása", () => {
  it("egyezésnél a kosár a sütibe kerül, az azonosítója nem megy a böngészőnek", async () => {
    adat.valasz = { ok: true, adat: { cart_id: "cart_kitalalt", held: null } }
    const eredmeny = await kosarLinkMegnyitas("t", "1111")
    expect(adat.suti).toHaveBeenCalledWith("cart_kitalalt")
    expect(eredmeny).toEqual({ ok: true, masikKosar: false, foglalt: null })
    expect(JSON.stringify(eredmeny)).not.toContain("cart_kitalalt")
    expect(adat.keresek[0]).toMatchObject({
      ut: "/store/staff-cart-link/open",
      body: { token: "t", postal_code: "1111" },
    })
  })

  it("elutasításnál nincs süti", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    adat.valasz = {
      ok: false,
      allapot: 409,
      kod: "staff_link_contact_mismatch",
    }
    expect(await kosarLinkMegnyitas("t", "9999")).toEqual({
      ok: false,
      kulcs: "phoneCart.mismatch",
    })
    expect(adat.suti).not.toHaveBeenCalled()
  })

  const siker = {
    ok: true,
    adat: { cart_id: "cart_kitalalt", held: null },
  }

  it("másik, nem üres kosár mellett a süti csak cserére íródik át", async () => {
    adat.valasz = siker
    adat.mostani = "cart_masik"
    adat.kosar = { items: [{ id: "sor" }] }
    expect(await kosarLinkMegnyitas("t", "1111")).toEqual({
      ok: true,
      masikKosar: true,
    })
    expect(adat.suti).not.toHaveBeenCalled()
    expect(await kosarLinkMegnyitas("t", "1111", true)).toMatchObject({
      masikKosar: false,
    })
    expect(adat.suti).toHaveBeenCalledWith("cart_kitalalt")
  })

  it.each([
    ["ugyanaz a kosár", "cart_kitalalt", { items: [{ id: "sor" }] }],
    ["a másik kosár üres", "cart_masik", { items: [] }],
    ["a másik kosár már nincs meg", "cart_masik", null],
  ])("kérdés nélkül, ha %s", async (_nev, mostani, kosar) => {
    adat.valasz = siker
    adat.mostani = mostani
    adat.kosar = kosar
    expect(await kosarLinkMegnyitas("t", "1111")).toMatchObject({
      masikKosar: false,
    })
    expect(adat.suti).toHaveBeenCalledWith("cart_kitalalt")
  })
})
