import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({ client: { fetch: vi.fn() } }))
vi.mock("@lib/config", () => ({ sdk }))
const nav = vi.hoisted(() => ({ redirect: vi.fn() }))
vi.mock("next/navigation", () => nav)
const sutik = vi.hoisted(() => ({ set: vi.fn(), remove: vi.fn() }))
vi.mock("./cookies", () => ({
  setPenztarUzenet: sutik.set,
  removePenztarUzenet: sutik.remove,
  getAuthHeaders: vi.fn(async () => ({ authorization: "Bearer x" })),
  getCacheOptions: vi.fn(async () => ({})),
  getCacheTag: vi.fn(async () => "tag"),
  getCartId: vi.fn(async () => "cart_1"),
  removeCartId: vi.fn(),
  setCartId: vi.fn(),
}))
vi.mock("./regions", () => ({ getRegion: vi.fn() }))
vi.mock("next/cache", () => ({ updateTag: vi.fn() }))

import { RENDELES_KEDVEZMENY_BONTAS } from "@lib/util/penztar-uzenet"

import { placeOrder, tovabbHaMarLeadva } from "./cart"

const valaszok = (split: unknown) =>
  sdk.client.fetch.mockImplementation(async (ut: string) => {
    if (ut.endsWith("/complete-split")) {
      if (split instanceof Error) throw split
      return split
    }
    if (ut.startsWith("/store/carts/"))
      return {
        cart: { id: "cart_1", shipping_address: { country_code: "HU" } },
      }
    throw new Error(`váratlan út: ${ut}`)
  })

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}))
afterEach(() => vi.clearAllMocks())

/**
 * A LEADÁS (P4-2b). MI PIROSIT: ha nem a bontó utat hívja; ha nem az első (a
 * kiszállított) rendelésre visz; ha az országkódot nem a leadás előtt olvassa;
 * ha egy elutasított leadás sikernek látszik.
 */
describe("a rendelés leadása", () => {
  it("a bontó utat hívja, és az első rendelés visszaigazolására visz", async () => {
    valaszok({
      orders: [
        { id: "order_1", display_id: 12 },
        { id: "order_2", display_id: 13 },
      ],
      pending_pickup_cart_id: null,
    })
    await placeOrder("cart_1")
    const utak = sdk.client.fetch.mock.calls.map(([ut]) => ut)
    expect(utak).toContain("/store/carts/cart_1/complete-split")
    expect(utak.indexOf("/store/carts/cart_1")).toBeLessThan(
      utak.indexOf("/store/carts/cart_1/complete-split"),
    )
    expect(nav.redirect).toHaveBeenCalledWith("/hu/order/order_1/confirmed")
  })

  /*
    A NYELV MEGMARAD (a kirakat angol nézete, 2026-11-19): az angol pénztár leadása a MAGYAR visszaigazoló lapra vitt. MI PIROSIT: ha az oldal
    szegmense nem jut el az átirányításig; ha az ország a szegmensből jön (a cím országa dönt); ha hiányzó vagy furcsa szegmensnél nem a
    magyar út marad.
  */
  it("az angol pénztár leadása az angol visszaigazoló lapra visz", async () => {
    valaszok({
      orders: [{ id: "order_1", display_id: 12 }],
      pending_pickup_cart_id: null,
    })
    await placeOrder("cart_1", "en-hu")
    expect(nav.redirect).toHaveBeenCalledWith("/en-hu/order/order_1/confirmed")
  })

  it("szegmens nélkül vagy furcsa szegmensnél a magyar út marad", async () => {
    for (const szegmens of [undefined, "", "xx-yy", "../x"]) {
      nav.redirect.mockClear()
      valaszok({
        orders: [{ id: "order_1", display_id: 12 }],
        pending_pickup_cart_id: null,
      })
      await placeOrder("cart_1", szegmens)
      expect(nav.redirect, String(szegmens)).toHaveBeenCalledWith(
        "/hu/order/order_1/confirmed",
      )
    }
  })

  it("függő bolti rendelésnél is a meglévő rendelésre visz", async () => {
    valaszok({
      orders: [{ id: "order_1", display_id: 12 }],
      pending_pickup_cart_id: "cart_pickup_1",
    })
    await placeOrder("cart_1")
    expect(nav.redirect).toHaveBeenCalledWith("/hu/order/order_1/confirmed")
  })

  it("elutasított leadásnál magyar hibát ad, és nem visz sehova", async () => {
    valaszok(new Error("This cart has pickup-only and shipped items together"))
    const eredmeny = await placeOrder("cart_1")
    expect(eredmeny.ok).toBe(false)
    expect(nav.redirect).not.toHaveBeenCalled()
  })

  it("ha egy egyedi darab közben elkelt, a kosárhoz visz, a darab kezelőjével (V2.5)", async () => {
    valaszok(
      new Error(
        'unique_piece_sold:[{"title":"WYSIWYG Acropora","handle":"wysiwyg-acropora"}]',
      ),
    )
    await placeOrder("cart_1")
    expect(nav.redirect).toHaveBeenCalledWith(
      "/hu/cart?elkelt=wysiwyg-acropora",
    )
  })

  it("az angol pénztárról az elkelt darab az angol kosárhoz visz", async () => {
    valaszok(
      new Error(
        'unique_piece_sold:[{"title":"WYSIWYG Acropora","handle":"wysiwyg-acropora"}]',
      ),
    )
    await placeOrder("cart_1", "en-hu")
    expect(nav.redirect).toHaveBeenCalledWith(
      "/en-hu/cart?elkelt=wysiwyg-acropora",
    )
  })

  it("egy rossz alakú elkelt-üzenet nem visz sehova: marad a mai hibamondat", async () => {
    valaszok(new Error("unique_piece_sold:[{nem json"))
    const eredmeny = await placeOrder("cart_1")
    expect(eredmeny.ok).toBe(false)
    expect(nav.redirect).not.toHaveBeenCalled()
  })

  it("ha a bontás megváltoztatná a kedvezményt, megmondja a vevőnek, mit tehet", async () => {
    valaszok(
      new Error(
        "split_discount_changed: the discount changes when this cart is split into two orders, so nothing was placed",
      ),
    )
    const eredmeny = await placeOrder("cart_1")
    expect(eredmeny).toEqual({
      ok: false,
      uzenet: RENDELES_KEDVEZMENY_BONTAS,
      // a szótár-kulcs ugyanerre a mondatra: a böngésző a lap nyelvén írja ki
      kod: "checkoutPayment.errSplitDiscount",
    })
    expect(RENDELES_KEDVEZMENY_BONTAS).toContain("külön kosárban")
    expect(RENDELES_KEDVEZMENY_BONTAS).toContain("kupon")
    expect(nav.redirect).not.toHaveBeenCalled()
  })
})

/**
 * MEGERŐSÍTETT KÖZÖS KÁRTYÁS FIZETÉS UTÁN ELBUKOTT LEADÁS (2dbd6e5f). MI PIROSIT: ha a zárolás és a bontás a helyén marad; ha a
 * visszarendezés a lezárás kérdése ELŐTT indul; ha egy közben leadott kosárnál nem a visszaigazolás jön; ha a sikertelen
 * visszarendezés ugyanazt mondja, mint a sikeres; ha a jelző nélkül is visszarendez.
 */
type Lekeres = { query?: { fields?: string } }

describe("elbukott leadás a kártya megerősítése után", () => {
  const vilag = (o: {
    bontas: unknown[]
    lezart?: boolean
    rejoin?: unknown
  }) => {
    const bontas = [...o.bontas]
    sdk.client.fetch.mockImplementation(async (ut: string, opt?: Lekeres) => {
      if (ut.endsWith("/complete-split")) {
        const kovetkezo = bontas.shift()
        if (kovetkezo instanceof Error) throw kovetkezo
        return kovetkezo
      }
      if (ut.endsWith("/stripe-rejoin")) {
        if (o.rejoin instanceof Error) throw o.rejoin
        return o.rejoin ?? { rejoined: true }
      }
      if (opt?.query?.fields === "id,completed_at")
        return { cart: { id: "cart_1", completed_at: o.lezart ? "x" : null } }
      return {
        cart: { id: "cart_1", shipping_address: { country_code: "HU" } },
      }
    })
  }
  const utak = () => sdk.client.fetch.mock.calls.map(([ut]) => String(ut))
  const RENDELES = {
    orders: [{ id: "order_1", display_id: 12 }],
    pending_pickup_cart_id: null,
  }
  const kozos = { megerositettKartya: true }

  it("nincs rendelés: visszarendez, és megmondja, hogy a zárolást visszavontuk", async () => {
    vilag({ bontas: [new Error("nem sikerult")] })

    const eredmeny = await placeOrder("cart_1", "hu", kozos)

    expect(eredmeny).toMatchObject({
      ok: false,
      kod: "checkoutPayment.errNotPlacedReleased",
    })
    // the sentence also goes where a redrawn checkout finds it
    expect(sutik.set).toHaveBeenCalledWith("cart_1", "elengedve")
    expect(sutik.remove.mock.invocationCallOrder[0]).toBeLessThan(
      sutik.set.mock.invocationCallOrder[0]!,
    )
    expect(nav.redirect).not.toHaveBeenCalled()
  })

  // 6f5b8911: too little stock is named after the release too, on the button and on the redrawn page
  it("kevés készlet a feloldás után: a mondat megnevezi a terméket, a lap is megkapja", async () => {
    vilag({
      bontas: [new Error('not_enough_stock:[{"title":"Reef só 5 kg"}]')],
    })

    const eredmeny = await placeOrder("cart_1", "hu", kozos)

    expect(eredmeny).toMatchObject({
      ok: false,
      kod: "checkoutPayment.errNotEnoughStockReleased",
      parameterek: { title: "Reef só 5 kg" },
    })
    expect((eredmeny as { uzenet: string }).uzenet).toContain("Reef só 5 kg")
    expect(sutik.set).toHaveBeenCalledWith(
      "cart_1",
      "elengedveKeves",
      "Reef só 5 kg",
    )
  })

  // b3ac8a37: `completed_at` read without the cart's lock is also set while a completion that then fails is running
  it("a zár nélkül lezártnak látszó kosár nem elég: a háttér zár alatti válasza dönt", async () => {
    vilag({ bontas: [new Error("nem")], lezart: true })

    const eredmeny = await placeOrder("cart_1", "hu", kozos)

    expect(eredmeny).toMatchObject({
      ok: false,
      kod: "checkoutPayment.errNotPlacedReleased",
    })
    expect(nav.redirect).not.toHaveBeenCalled()
  })

  it("a háttér a zár alatt már rendelést talált: a visszaigazolásra visz", async () => {
    vilag({
      bontas: [new Error("webhook"), RENDELES],
      rejoin: { rejoined: false, order_id: "order_1" },
    })

    await placeOrder("cart_1", "hu", kozos)

    expect(nav.redirect).toHaveBeenCalledWith("/hu/order/order_1/confirmed")
  })

  it("a visszarendezés is elbukik: külön mondat, a zárolásról és a hiányzó tételről", async () => {
    vilag({ bontas: [new Error("nem")], rejoin: new Error("500") })

    const eredmeny = await placeOrder("cart_1", "hu", kozos)

    expect(eredmeny).toMatchObject({
      ok: false,
      kod: "checkoutPayment.errNotPlacedHoldKept",
    })
    if (!eredmeny.ok) expect(eredmeny.uzenet).toContain("zárolás maradhat")
    expect(sutik.set).toHaveBeenCalledWith("cart_1", "sikertelen")
  })

  it("jelző nélkül (nem közös kártya) nem rendez vissza semmit", async () => {
    vilag({ bontas: [new Error("nem")] })

    await placeOrder("cart_1", "hu")

    expect(utak()).not.toContain("/store/carts/cart_1/stripe-rejoin")
    expect(sutik.set).not.toHaveBeenCalled()
  })

  it("a már leadott kosár a visszaigazolásra visz; a nyitottnál nem történik semmi", async () => {
    vilag({ bontas: [RENDELES], lezart: true })
    expect((await tovabbHaMarLeadva("hu")).leadva).toBe(true)
    expect(nav.redirect).toHaveBeenCalledWith("/hu/order/order_1/confirmed")

    vi.clearAllMocks()
    vilag({ bontas: [] })
    expect(await tovabbHaMarLeadva("hu")).toEqual({ leadva: false })
    expect(utak()).not.toContain("/store/carts/cart_1/complete-split")
  })
})

// 9162016f: a plain card cart too, and no sentence says "not placed" where an order exists
describe("elbukott leadás a nem vegyes kártyás kosárnál", () => {
  const vilag = (o: {
    bontas: unknown[]
    lezart?: boolean
    rejoin?: unknown
  }) => {
    const bontas = [...o.bontas]
    sdk.client.fetch.mockImplementation(
      async (ut: string, opt?: { query?: { fields?: string } }) => {
        if (ut.endsWith("/complete-split")) {
          const kovetkezo = bontas.shift()
          if (kovetkezo instanceof Error) throw kovetkezo
          return kovetkezo
        }
        if (ut.endsWith("/stripe-rejoin"))
          return o.rejoin ?? { rejoined: false, released: true }
        if (opt?.query?.fields === "id,completed_at")
          return { cart: { id: "cart_1", completed_at: o.lezart ? "x" : null } }
        return {
          cart: { id: "cart_1", shipping_address: { country_code: "HU" } },
        }
      },
    )
  }
  const kartya = { megerositettKartya: true }

  it("a visszarendezés a zárolás elengedését kéri, és az elengedettet mondja", async () => {
    vilag({ bontas: [new Error("nem")] })

    const eredmeny = await placeOrder("cart_1", "hu", kartya)

    expect(eredmeny).toMatchObject({
      ok: false,
      kod: "checkoutPayment.errNotPlacedReleased",
    })
    expect(sdk.client.fetch).toHaveBeenCalledWith(
      "/store/carts/cart_1/stripe-rejoin",
      expect.objectContaining({ body: { release_card: true } }),
    )
  })

  it.each([
    [
      "a háttér a zár alatt talált rendelést",
      { rejoin: { rejoined: false, order_id: "order_1" } },
    ],
  ])(
    "ha van rendelés, de a visszaigazolás nem jön meg, nem mondja, hogy nem jött létre: %s",
    async (_nev, o) => {
      vilag({ bontas: [new Error("egy"), new Error("ketto")], ...o })

      const eredmeny = await placeOrder("cart_1", "hu", kartya)

      expect(eredmeny).toMatchObject({
        ok: false,
        kod: "checkoutPayment.errOrderMadeNoPage",
      })
      expect(sutik.set).toHaveBeenCalledWith("cart_1", "leadva")
    },
  )

  it("elkelt darabnál is megmarad a mondat a zárolásról, mielőtt a kosárhoz visz", async () => {
    vilag({
      bontas: [
        new Error('unique_piece_sold:[{"title":"Korall","handle":"korall-1"}]'),
      ],
    })
    nav.redirect.mockImplementation(() => {
      throw new Error("REDIRECT")
    })

    await expect(placeOrder("cart_1", "hu", kartya)).rejects.toThrow("REDIRECT")

    expect(sutik.set).toHaveBeenCalledWith("cart_1", "elengedve")
  })
})

// b3ac8a37: a placement nobody pressed names the cart and the intent, and places nothing on any difference
describe("leadás gombnyomás nélkül", () => {
  const RENDELES = {
    orders: [{ id: "order_1", display_id: 12 }],
    pending_pickup_cart_id: null,
  }
  const gombNelkul = {
    megerositettKartya: true,
    gombNelkul: { paymentIntent: "pi_1" },
  }
  const hivas = (vege: string) =>
    sdk.client.fetch.mock.calls.filter(([ut]) => String(ut).endsWith(vege))
  beforeEach(() => {
    nav.redirect.mockReset()
  })

  it("a fizetés azonosítója a kéréssel megy, gombnyomásnál nem", async () => {
    valaszok(RENDELES)
    await placeOrder("cart_1", "hu", gombNelkul)
    await placeOrder("cart_1", "hu", { megerositettKartya: true })

    const [elso, masodik] = hivas("/complete-split")
    expect(elso![1]).toMatchObject({ body: { payment_intent: "pi_1" } })
    expect(masodik![1]).not.toHaveProperty("body")
  })

  // 6007ea6d
  it("a gomb melletti végösszeg a kéréssel megy; eltérésnél a lap teteje is megmondja, miért állt meg", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    sutik.set.mockClear()
    valaszok(new Error("cart_price_changed: the page showed 59980"))
    expect(
      await placeOrder("cart_1", "hu", { latottOsszeg: 59980 }),
    ).toMatchObject({ ok: false, kod: "checkoutPayment.errPriceChanged" })
    expect(hivas("/complete-split").at(-1)![1]).toMatchObject({
      body: { seen_total: 59980 },
    })
    expect(sutik.set).toHaveBeenCalledWith("cart_1", "arValtozott")
  })

  it("`payment_changed`: semmit nem old fel, és megmondja, miért nem adta le", async () => {
    valaszok(new Error("payment_changed: not the confirmed one"))

    expect(await placeOrder("cart_1", "hu", gombNelkul)).toMatchObject({
      ok: false,
      kod: "checkoutPayment.errPaymentChanged",
    })

    expect(hivas("/stripe-rejoin")).toHaveLength(0)
    expect(nav.redirect).not.toHaveBeenCalled()
    expect(sutik.set).not.toHaveBeenCalled()
  })

  // mi pirosít: ha a régit leadja; ha azt mondja, hogy nem adtuk le; ha levelet ígér egy levél nélküli boltban
  it.each([
    [
      "levelező bolt",
      { mail_on: true },
      "masikKosar",
      "otherCartStarted",
      true,
    ],
    [
      "kikapcsolt levelek",
      { mail_on: false },
      "masikKosarLevelNelkul",
      "otherCartStartedNoMail",
      false,
    ],
    [
      "nem olvasható állapot",
      new Error("502"),
      "masikKosarLevelNelkul",
      "otherCartStartedNoMail",
      false,
    ],
  ] as const)(
    "közben másik kosár lett a sütiben: a régit nem adja le (%s)",
    async (_nev, allapot, fajta, kulcs, level) => {
      sdk.client.fetch.mockImplementation(async (ut: string) => {
        if (ut !== "/health/mail-redirect")
          throw new Error(`váratlan út: ${ut}`)
        if (allapot instanceof Error) throw allapot
        return allapot
      })

      const eredmeny = await placeOrder("cart_regi", "hu", gombNelkul)

      expect(eredmeny).toMatchObject({
        ok: false,
        kod: `checkoutPayment.${kulcs}`,
      })
      expect(/e-mail/.test(eredmeny.ok ? "" : eredmeny.uzenet)).toBe(level)
      // the sentence is bound to the cart the buyer now has
      expect(sutik.set).toHaveBeenCalledWith("cart_1", fajta)
      expect(hivas("/complete-split")).toHaveLength(0)
    },
  )
})
