import { afterEach, describe, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({
  store: {
    cart: {
      update: vi.fn(async () => ({ cart: { id: "cart_1" } })),
      create: vi.fn(),
    },
  },
  client: {
    fetch: vi.fn(async () => ({ cart: { id: "cart_1", region_id: "reg_1" } })),
  },
}))
vi.mock("@lib/config", () => ({
  sdk,
  BOLT_CIME: "https://bolt.test",
  BOLT_KULCS: "pk_test",
}))
vi.mock("./cookies", () => ({
  getAuthHeaders: vi.fn(async () => ({})),
  getCacheOptions: vi.fn(async () => ({})),
  getCacheTag: vi.fn(async () => "carts"),
  getCartId: vi.fn(async () => "cart_1"),
  removeCartId: vi.fn(),
  setCartId: vi.fn(),
}))
vi.mock("./regions", () => ({
  getRegion: vi.fn(async () => ({ id: "reg_1" })),
}))
vi.mock("next/cache", () => ({ updateTag: vi.fn() }))
const nav = vi.hoisted(() => ({ redirect: vi.fn() }))
vi.mock("next/navigation", () => nav)
const bolt = vi.hoisted(() => ({ boltKeres: vi.fn() }))
vi.mock("@lib/util/bolt-keres", () => bolt)

import { ajandekkartyaKosarba, setAddresses } from "./cart"

/*
  AZ AJÁNDÉKKÁRTYA ÚTJA A PÉNZTÁRBA (fc2b3d19, S4). MI PIROSÍT: a választás nem a kosár saját vásárlási végpontjára, vagy nem
  változatlanul megy; a siker nem a cím lépésére visz; a webshop kódja nem a vevőnek szóló kulcs lesz; a kártya-kosár címe után a
  (nem létező) szállítási lépés jön, vagy egy árus kosár a szállítást ugorja át.
*/
afterEach(() => vi.clearAllMocks())

const VALASZTAS = {
  design_id: "korall",
  amount: 10_000,
  message: "Boldog karácsonyt!",
  from_name: "Anna",
  recipient_email: "cimzett@example.test",
  to_self: false,
  send_at: null,
}

describe("ajandekkartyaKosarba", () => {
  it("a kosár vásárlási végpontjára megy, változatlanul, és sikerre a cím lépésére visz", async () => {
    bolt.boltKeres.mockResolvedValue({ ok: true, allapot: 200 })
    await ajandekkartyaKosarba("hu", VALASZTAS)
    expect(bolt.boltKeres).toHaveBeenCalledWith(
      expect.objectContaining({
        ut: "/store/carts/cart_1/gift-card-purchase",
        method: "POST",
        body: VALASZTAS,
      }),
    )
    expect(nav.redirect).toHaveBeenCalledWith("/hu/checkout?step=address")
  })

  it("a webshop elutasítása a vevőnek szóló kulcs, átirányítás nélkül", async () => {
    bolt.boltKeres.mockResolvedValue({
      ok: false,
      allapot: 409,
      kod: "gift_card_purchase_mixed_cart",
      uzenet: "x",
    })
    vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await ajandekkartyaKosarba("en-hu", VALASZTAS)).toEqual({
      ok: false,
      kod: "giftCardPage.errorMixedCart",
    })
    expect(nav.redirect).not.toHaveBeenCalled()
  })
})

const urlap = (extra: Record<string, string>) => {
  const f = new FormData()
  const alap: Record<string, string> = {
    "shipping_address.first_name": "Minta",
    "shipping_address.last_name": "Vevő",
    "shipping_address.address_1": "Minta utca 12.",
    "shipping_address.company": "",
    "shipping_address.postal_code": "1111",
    "shipping_address.city": "Budapest",
    "shipping_address.country_code": "hu",
    "shipping_address.province": "",
    "shipping_address.phone": "+36 30 000 0000",
    email: "minta@example.com",
    same_as_billing: "on",
    page_segment: "hu",
  }
  for (const [k, v] of Object.entries({ ...alap, ...extra })) f.set(k, v)
  return f
}

describe("setAddresses: a következő lépés", () => {
  it("a kártya-kosár (digitalis=1) a fizetésre megy, az árus a szállításra", async () => {
    await setAddresses(null, urlap({ digitalis: "1" }))
    expect(nav.redirect).toHaveBeenLastCalledWith("/hu/checkout?step=payment")
    await setAddresses(null, urlap({}))
    expect(nav.redirect).toHaveBeenLastCalledWith("/hu/checkout?step=delivery")
  })
})
