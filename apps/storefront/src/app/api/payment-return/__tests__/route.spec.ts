import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({ fetch: vi.fn() }))
vi.mock("@lib/config", () => ({ sdk: { client: { fetch: sdk.fetch } } }))
const suti = vi.hoisted(() => ({ kosar: "cart-1" as string | undefined }))
vi.mock("server-only", () => ({}))
vi.mock("@lib/data/cookies", () => ({
  NINCS_KOSAR: "nincs",
  getAuthHeaders: vi.fn(async () => ({})),
  getCacheTag: vi.fn(async (tag: string) => `${tag}-cimke`),
  getCartId: vi.fn(async () => suti.kosar),
  setCartId: vi.fn(async () => {}),
  removeCartId: vi.fn(async () => {}),
  setPenztarUzenet: vi.fn(async () => {}),
  setRendelesMegtekintes: vi.fn(async () => {}),
}))
// a Next 16-ban az `updateTag` route handlerben HIBAT DOB (csak szerver-akcioban el): a mock ezt adja vissza, hogy egy route-bol elerheto updateTag piros legyen
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  updateTag: vi.fn(() => {
    throw new Error("updateTag csak szerver-akcioban hasznalhato")
  }),
}))
vi.mock("@lib/data/cart", () => ({
  placeOrder: vi.fn(async () => ({ ok: true })),
}))
vi.mock("@lib/data/stripe-visszarendezes", () => ({
  stripeVisszarendezesHivas: vi.fn(async () => "valtozatlan"),
}))

import { placeOrder } from "@lib/data/cart"
import {
  removeCartId,
  setCartId,
  setPenztarUzenet,
  setRendelesMegtekintes,
} from "@lib/data/cookies"
import { stripeVisszarendezesHivas } from "@lib/data/stripe-visszarendezes"
import { revalidateTag, updateTag } from "next/cache"
import { GET } from "../route"

const KOSAR = {
  cart: {
    payment_collection: {
      payment_sessions: [{ data: { id: "pi_1", client_secret: "cs_1" } }],
    },
  },
}

beforeEach(() => {
  suti.kosar = "cart-1"
  sdk.fetch.mockReset().mockResolvedValue(KOSAR)
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => vi.clearAllMocks())

const keres = (status: string, fejlec: Record<string, string> = {}) =>
  new NextRequest(
    `https://shop.example/api/payment-return?cart_id=cart-1&country_code=hu&payment_intent=pi_1&payment_intent_client_secret=cs_1&redirect_status=${status}`,
    { headers: fejlec },
  )

/**
 * A 3-D SECURE UTÁNI VISSZATÉRÉS (Balázs 2026-10-01, vegyes kosár). MI
 * PIROSÍT: ha egy sikertelen visszatérés után a vegyes kosár bontva, a
 * zárolás a kártyán maradna; ha egy sikeres visszatérés is visszarendezne;
 * ha a route `updateTag`-et ér el (Next 16: route handlerben hibát dob, a vevő szerverhibát kap).
 */
describe("GET /api/payment-return", () => {
  it("sikertelen fizetés: a kosár visszarendeződik, a vevő a fizetési lépésre jut", async () => {
    const valasz = await GET(keres("failed"))
    expect(stripeVisszarendezesHivas).toHaveBeenCalledWith("cart-1")
    // route handler: azonnali lejarat, NEM updateTag (az itt dobna, a vevo szerverhibat kapna a fizetesi lepes helyett)
    expect(revalidateTag).toHaveBeenCalledWith("carts-cimke", { expire: 0 })
    expect(updateTag).not.toHaveBeenCalled()
    expect(valasz.headers.get("location")).toContain(
      "/hu/checkout?step=payment",
    )
    expect(placeOrder).not.toHaveBeenCalled()
  })

  /*
    A REDESIGN OTA (2026-10-05) A SIKERES VISSZATERES NEM ITT AD LE, hanem a
    fizetesi lepes "Ellenőrzés…" allapotaba visz (477:619), es a leadas ott
    fut. MI PIROSIT: ha az utvonal ujra maga adna le (a vevo nem latna az
    ellenorzest), vagy ha nem az ellenorzes jelzesevel vinne vissza.
  */
  it("sikeres fizetés: nem rendez vissza, és az ellenőrzés állapotába visz", async () => {
    const valasz = await GET(keres("succeeded"))
    expect(stripeVisszarendezesHivas).not.toHaveBeenCalled()
    expect(revalidateTag).not.toHaveBeenCalled()
    expect(placeOrder).not.toHaveBeenCalled()
    const cel = new URL(
      valasz.headers.get("location") ?? "",
      "https://shop.example",
    )
    expect(cel.pathname).toBe("/hu/checkout")
    expect(cel.searchParams.get("step")).toBe("payment")
    expect(cel.searchParams.get("ellenorzes")).toBe("1")
    // the step places only for this payment (b3ac8a37)
    expect(cel.searchParams.get("payment_intent")).toBe(
      keres("succeeded").nextUrl.searchParams.get("payment_intent"),
    )
  })

  /*
    A LOCATION A PROXY MOGOTT IS A VEVO HOSZTJARA MUTAT (kartya a9813f18). A route handlerben a `req.nextUrl.origin` a kontener sajat cime (`https://localhost:8000`
    a teszt kirakaton), ezert az abszolut atiranyitas a vevot oda kuldte. MI PIROSIT: egy ag abszolut Location-t ad, vagy a Location a kontener cimet tartalmazza; a
    country_code egy `//evil.example` alaku ertekkel protokoll-relativ (nyilt) atiranyitast csinal.
  */
  const proxyMogotti = (
    status: string | null,
    kulcs = "cart_id=cart-1&payment_intent=pi_1&payment_intent_client_secret=cs_1",
    orszag = "hu",
  ) =>
    new NextRequest(
      `https://localhost:8000/api/payment-return?${kulcs}&country_code=${encodeURIComponent(orszag)}${status ? `&redirect_status=${status}` : ""}`,
      {
        headers: {
          host: "localhost:8000",
          "x-forwarded-host": "shop.example.test",
          "x-forwarded-proto": "https",
        },
      },
    )

  it("proxy mogott mind a harom atiranyitas RELATIV Location, a kontener cimet nem tartalmazza", async () => {
    const elutasitott = await GET(
      proxyMogotti(
        "failed",
        "payment_intent=pi_1&payment_intent_client_secret=cs_1",
      ),
    ) // cart_id nelkul
    const sikertelen = await GET(proxyMogotti("failed"))
    const sikeres = await GET(proxyMogotti("succeeded"))
    for (const valasz of [elutasitott, sikertelen, sikeres]) {
      expect(valasz.status).toBe(307)
      const cel = valasz.headers.get("location") ?? ""
      expect(cel.startsWith("/hu/"), cel).toBe(true)
      expect(cel, cel).not.toMatch(/localhost|:\/\//)
    }
    expect(elutasitott.headers.get("location")).toBe(
      "/hu/cart?error=payment_failed",
    )
    expect(sikertelen.headers.get("location")).toContain(
      "/hu/checkout?step=payment",
    )
  })

  it("a country_code csak ket kisbetu lehet: egy //evil.example alaku ertek nem lesz protokoll-relativ atiranyitas", async () => {
    for (const rossz of [
      "//evil.example",
      "/evil.example",
      "\\\\evil.example",
      "hu/../..",
      "HU",
      "hun",
      "",
    ]) {
      const valasz = await GET(proxyMogotti("failed", undefined, rossz))
      const cel = valasz.headers.get("location") ?? ""
      expect(cel, rossz).not.toMatch(/^\/\/|^\/\\|evil/)
      expect(cel.startsWith("/checkout?"), `${rossz} -> ${cel}`).toBe(true)
    }
  })
})

/**
 * A BÖNGÉSZŐ KOSARA A VISSZATÉRÉSKOR SOHA NEM CSERÉLŐDIK, ÉS A FIZETETT RENDELÉS AKKOR IS LÉTREJÖN. MI PIROSÍT: az út bármilyen
 * ágon kosarat ír vagy töröl; egy más böngészőben visszatérő vevő fizetése leadás nélkül marad, vagy nem a megerősített
 * fizetésre kéri; a bizonytalan állapot elengedi a zárolást; vagy a vevő szó nélkül marad.
 */
describe("GET /api/payment-return, ha a böngésző nem a kifizetett kosarat tartja", () => {
  const leadasok = () =>
    sdk.fetch.mock.calls.filter(([ut]) =>
      String(ut).endsWith("/complete-split"),
    )
  /** The cart's read, then one answer for each placing call. */
  const hatter = (...valaszok: (object | Error)[]) =>
    sdk.fetch.mockImplementation(async (ut: string) => {
      if (!ut.endsWith("/complete-split")) return KOSAR
      const valasz = valaszok.shift()
      if (valasz instanceof Error) throw valasz
      return valasz
    })
  const allapottal = (uzenet: string, status?: number) =>
    Object.assign(new Error(uzenet), { status })
  const rendeles = { orders: [{ id: "order_1" }, { id: "order_2" }] }

  afterEach(() => {
    expect(setCartId).not.toHaveBeenCalled()
    expect(removeCartId).not.toHaveBeenCalled()
    expect(updateTag).not.toHaveBeenCalled()
  })

  describe.each([
    ["nincs kosara", undefined, "nincs"],
    ["más kosara van", "cart-sajat", "cart-sajat"],
  ])("%s", (_nev, kosar, uzenetKosara) => {
    beforeEach(() => {
      suti.kosar = kosar
    })

    it("jóváhagyott fizetés: a rendelés erre a fizetésre létrejön, és a visszaigazolás jön", async () => {
      hatter(rendeles)
      const valasz = await GET(keres("succeeded"))
      expect(leadasok()).toHaveLength(1)
      expect(leadasok()[0]).toMatchObject([
        "/store/carts/cart-1/complete-split",
        { method: "POST", body: { payment_intent: "pi_1" } },
      ])
      expect(setRendelesMegtekintes).toHaveBeenCalledWith([
        "order_1",
        "order_2",
      ])
      expect(valasz.headers.get("location")).toBe("/hu/order/order_1/confirmed")
      expect(setPenztarUzenet).not.toHaveBeenCalled()
      expect(stripeVisszarendezesHivas).not.toHaveBeenCalled()
    })

    it("elutasított fizetés: nincs leadás, a zárolás elengedve, a vevő megtudja", async () => {
      const valasz = await GET(keres("failed"))
      expect(leadasok()).toHaveLength(0)
      expect(stripeVisszarendezesHivas).toHaveBeenCalledWith("cart-1")
      expect(setPenztarUzenet).toHaveBeenCalledWith(
        uzenetKosara,
        "masholNemSikerult",
      )
      expect(valasz.headers.get("location")).toBe("/hu/cart")
    })

    it("elutasított cím, de a fizetés azóta átment: a meglévő rendelés jön, mondat nélkül", async () => {
      hatter(rendeles)
      vi.mocked(stripeVisszarendezesHivas).mockResolvedValueOnce("leadva")
      const valasz = await GET(keres("failed"))
      expect(leadasok()[0]).toMatchObject([
        "/store/carts/cart-1/complete-split",
        { body: { payment_intent: "pi_1" } },
      ])
      expect(valasz.headers.get("location")).toBe("/hu/order/order_1/confirmed")
      expect(setPenztarUzenet).not.toHaveBeenCalled()
    })

    it.each([502, undefined])(
      "a háttér első hibája (%s): még egy próba, és nincs elengedés",
      async (status) => {
        hatter(allapottal("x", status), rendeles)
        const valasz = await GET(keres("succeeded"))
        expect(leadasok()).toHaveLength(2)
        expect(stripeVisszarendezesHivas).not.toHaveBeenCalled()
        expect(valasz.headers.get("location")).toBe(
          "/hu/order/order_1/confirmed",
        )
      },
    )

    it("elbukott leadás: a kártya zárolása elengedve, a vevő megtudja", async () => {
      hatter(allapottal("sold out", 400), rendeles)
      vi.mocked(stripeVisszarendezesHivas).mockResolvedValueOnce("elengedve")
      const valasz = await GET(keres("succeeded"))
      // a refusal is an answer: not asked again
      expect(leadasok()).toHaveLength(1)
      expect(stripeVisszarendezesHivas).toHaveBeenCalledWith("cart-1", {
        kartyaElengedes: true,
      })
      expect(setPenztarUzenet).toHaveBeenCalledWith(
        uzenetKosara,
        "masholElengedve",
      )
      expect(valasz.headers.get("location")).toBe("/hu/cart")
    })

    it("a webhook közben leadta: ugyanaz a rendelés jön", async () => {
      hatter(new Error("timeout"), new Error("timeout"), rendeles)
      vi.mocked(stripeVisszarendezesHivas).mockResolvedValueOnce("leadva")
      const valasz = await GET(keres("succeeded"))
      expect(leadasok()).toHaveLength(3)
      expect(valasz.headers.get("location")).toBe("/hu/order/order_1/confirmed")
    })

    it.each(["sikertelen", "valtozatlan"] as const)(
      "nem tudjuk, mi lett (%s): ellenőrizzük, és nem küldjük újra rendelni",
      async (allas) => {
        hatter(new Error("timeout"), new Error("timeout"))
        vi.mocked(stripeVisszarendezesHivas).mockResolvedValueOnce(allas)
        await GET(keres("succeeded"))
        expect(setPenztarUzenet).toHaveBeenCalledWith(
          uzenetKosara,
          "masholEllenorzes",
        )
      },
    )

    it.each(["payment_changed: x", "pickup_lines_back: x"])(
      "%s: semmit nem engedünk el",
      async (uzenet) => {
        hatter(allapottal(uzenet, 409))
        await GET(keres("succeeded"))
        expect(stripeVisszarendezesHivas).not.toHaveBeenCalled()
        expect(setPenztarUzenet).toHaveBeenCalledWith(
          uzenetKosara,
          "masholEllenorzes",
        )
      },
    )

    it("a megtekintési süti hibája nem veszi el a rendelést", async () => {
      hatter(rendeles)
      vi.mocked(setRendelesMegtekintes).mockRejectedValueOnce(new Error("x"))
      const valasz = await GET(keres("succeeded"))
      expect(valasz.headers.get("location")).toBe("/hu/order/order_1/confirmed")
    })

    it("idegen fizetési titokkal semmi nem történik", async () => {
      sdk.fetch.mockResolvedValue({
        cart: {
          payment_collection: {
            payment_sessions: [{ data: { id: "pi_1", client_secret: "más" } }],
          },
        },
      })
      const valasz = await GET(keres("succeeded"))
      expect(leadasok()).toHaveLength(0)
      expect(stripeVisszarendezesHivas).not.toHaveBeenCalled()
      expect(valasz.headers.get("location")).toBe(
        "/hu/cart?error=payment_failed",
      )
    })
  })

  it("a saját kosarával visszatérő vevőnél sem íródik kosár", async () => {
    await GET(keres("succeeded"))
    await GET(keres("failed"))
    expect(leadasok()).toHaveLength(0)
  })

  it.each([
    [{ "sec-fetch-mode": "no-cors", "sec-fetch-dest": "image" }],
    [{ "sec-fetch-mode": "navigate", "sec-fetch-dest": "iframe" }],
    [{ "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" }],
    [{ "sec-fetch-mode": "cors" }],
  ])("nem lapbetöltés: 403, és semmihez nem nyúl (%o)", async (fejlec) => {
    const valasz = await GET(keres("succeeded", fejlec as never))
    expect(valasz.status).toBe(403)
    expect(sdk.fetch).not.toHaveBeenCalled()
  })

  it("a bank átirányítása lapbetöltés: átmegy", async () => {
    const valasz = await GET(
      keres("succeeded", {
        "sec-fetch-mode": "navigate",
        "sec-fetch-dest": "document",
        "sec-fetch-site": "cross-site",
      }),
    )
    expect(valasz.status).toBe(307)
  })
})
