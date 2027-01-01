"use server"

import { alapValtozatNevNelkul } from "@lib/data/alap-valtozat"
import { megosztottKorlat } from "@lib/data/megosztott-korlat"
import { cegesAdatok, cimMetadata } from "@lib/util/penztar-adoszam"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { elkeltDarabokAzUzenetbol, elkeltKosarUt } from "@lib/util/elkelt-darab"
import { BOLT_CIME, BOLT_KULCS, sdk } from "@lib/config"
import { type Key } from "@lib/i18n/dictionary"
import { localeOf, segmentInLanguageOf, type Locale } from "@lib/i18n/locale"
import medusaError from "@lib/util/medusa-error"
import {
  hibaAllapota,
  kedvezmenyHibaUzenet,
  kedvezmenyUzenet,
} from "@lib/util/kedvezmeny-uzenet"
import { ajandekkartyaUzenet } from "@lib/util/ajandekkartya"
import { ajandekkartyaVasarlasUzenet } from "@lib/util/ajandekkartya-vasarlas"
import { boltKeres } from "@lib/util/bolt-keres"
import { kosarUzenet } from "@lib/util/kosar-uzenet"
import {
  kosarbaElutasitasMondat,
  LATOGATO_FOGLALAS_KORLAT,
} from "@lib/util/kosar-foglalas"
import { latogatoCimKulcs } from "@lib/util/latogato-cim"
import { latogatoLenyomat } from "@lib/util/latogato-lenyomat"
import { engedelyezett, latogatoKulcs } from "@lib/util/vendeg-korlat"
import {
  kosarbaTehetoMennyiseg,
  type KosarbaTetel,
} from "@modules/products/components/product-actions/minimum-order-quantity"
import compareAddresses from "@lib/util/compare-addresses"
import { hasznalhatoTelefon } from "@lib/util/szallitasi-telefon"
import {
  ASZF_ROGZITES_HIBA,
  ASZF_ROGZITES_HIBA_KOD,
  arValtozottAzUzenetben,
  jovairasElutasitva,
  fizetesHibaKod,
  fizetesHibaUzenet,
  MEGJEGYZES_MENTES_HIBA,
  MEGJEGYZES_MENTES_HIBA_KOD,
  TELEFON_MENTES_HIBA,
  TELEFON_MENTES_HIBA_KOD,
  rendelesHibaKod,
  kevesTermekHibabol,
  rendelesHibaParameterek,
  rendelesHibaUzenet,
  rendelesUzenet,
  rendelesUzenetKod,
  szallitasUzenet,
  szallitasUzenetKod,
} from "@lib/util/penztar-uzenet"
import { aszfElfogadasTorzs } from "@lib/util/aszf"
import { HttpTypes } from "@medusajs/types"
import { updateTag } from "next/cache"
import { redirect } from "next/navigation"
import { headers as keresFejlecek } from "next/headers"
import { foglalasLekerdezes } from "./kosar-foglalas-lekerdezes"
import {
  getAuthHeaders,
  getCacheOptions,
  getCacheTag,
  getCartId,
  removeCartId,
  getPenztarUzenet,
  removePenztarUzenet,
  setCartId,
  setPenztarUzenet,
  setRendelesMegtekintes,
} from "./cookies"
import { getRegion } from "./regions"
import {
  stripeVisszarendezesHivas,
  type Visszarendezes,
} from "./stripe-visszarendezes"

/**
 * Retrieves a cart by its ID. If no ID is provided, it will use the cart ID from the cookies.
 * @param cartId - optional - The ID of the cart to retrieve.
 * @returns The cart object if found, or null if not found.
 */
export async function retrieveCart(cartId?: string, fields?: string) {
  const id = cartId || (await getCartId())
  // +shipping_methods.data: a Foxpost-csomagpont a szallitasi mod adataban all,
  // es a Medusa bolti kosar-mezoi kozott nincs benne (merve 2026-09-29: a
  // penztar ezert nem tudta kiirni a kivalasztott pontot). *_address: a ceges
  // vasarlas adoszama a cim metadata.tax_id kulcsan all (c977aed2), es a cim
  // RELACIO: a `+billing_address.metadata` alak 200-at ad metadata nelkul, a
  // `*billing_address` hozza (merve a teszt Store API-n 2026-12-17, friss
  // kosaron; ettol nem latszott az adoszam a penztar osszegzojeben, V4).
  fields ??=
    "*items, *region, *items.product, *items.variant, *items.thumbnail, *items.metadata, +items.total, *promotions, +shipping_methods.name, +shipping_methods.data, *shipping_address, *billing_address, *credit_lines, +credit_line_total"

  if (!id) {
    return null
  }

  const headers = {
    ...(await getAuthHeaders()),
  }

  const next = {
    ...(await getCacheOptions("carts")),
  }

  return await sdk.client
    .fetch<HttpTypes.StoreCartResponse>(`/store/carts/${id}`, {
      method: "GET",
      query: {
        fields,
      },
      headers,
      next,
      cache: "force-cache",
    })
    .then(async ({ cart }: { cart: HttpTypes.StoreCart }) => {
      if (!cart?.items?.length) return cart
      const [items] = await alapValtozatNevNelkul([cart.items])
      return { ...cart, items }
    })
    .catch(() => null)
}

export async function getOrSetCart(countryCode: string) {
  const region = await getRegion(countryCode)

  if (!region) {
    throw new Error(`Region not found for country code: ${countryCode}`)
  }

  let cart = await retrieveCart(undefined, "id,region_id")

  const headers = {
    ...(await getAuthHeaders()),
  }

  if (!cart) {
    // EGYNYELVU BOLT: a starter itt a `/store/locales` vegpontrol lekerdezett
    // nyelvet adta at a kosarnak. A mi Medusankon az a vegpont nem letezik
    // (merve 2026-09-07: HTTP 404), tehat mindig `undefined` ment volna.
    const cartResp = await sdk.store.cart.create(
      { region_id: region.id },
      {},
      headers,
    )
    cart = cartResp.cart

    await setCartId(cart.id)

    const cartCacheTag = await getCacheTag("carts")
    updateTag(cartCacheTag)
  }

  if (cart && cart?.region_id !== region.id) {
    await sdk.store.cart.update(cart.id, { region_id: region.id }, {}, headers)
    const cartCacheTag = await getCacheTag("carts")
    updateTag(cartCacheTag)
  }

  return cart
}

export async function updateCart(data: HttpTypes.StoreUpdateCart) {
  const cartId = await getCartId()

  if (!cartId) {
    throw new Error("No existing cart found, please create one before updating")
  }

  const headers = {
    ...(await getAuthHeaders()),
  }

  return sdk.store.cart
    .update(cartId, data, {}, headers)
    .then(async ({ cart }: { cart: HttpTypes.StoreCart }) => {
      const cartCacheTag = await getCacheTag("carts")
      updateTag(cartCacheTag)

      const fulfillmentCacheTag = await getCacheTag("fulfillment")
      updateTag(fulfillmentCacheTag)

      return cart
    })
    .catch(medusaError)
}

/**
 * KOSARBA TETEL, EREDMENNYEL, NEM KIVETELLEL (kartya 6994c9a3), ugyanazert,
 * amiert az `updateLineItem` is igy dolgozik: egy dobott hiba uzenetet a Next
 * a szerver-muvelet hataran lecsereli. A `rendelesiMaximum` a termek
 * metaadatabol jon (a hivo ismeri a termeket); ha van, a kosarban mar levo
 * mennyiseggel egyutt vagjuk a maradek keretre, es a vevo megkapja, miert.
 */
/** A latogatonkenti foglalas-keret (V2.3 S2b; `LATOGATO_FOGLALAS_KORLAT`), ebben a kirakat-folyamatban. */
const foglalasKorlat = megosztottKorlat(
  "kosar-foglalas",
  LATOGATO_FOGLALAS_KORLAT,
)

export async function addToCart({
  variantId,
  quantity,
  countryCode,
  rendelesiMaximum = null,
}: {
  variantId: string
  quantity: number
  countryCode: string
  rendelesiMaximum?: number | null
}): Promise<KosarEredmeny> {
  if (!variantId) {
    throw new Error("Missing variant ID when adding to cart")
  }

  const cart = await getOrSetCart(countryCode)

  if (!cart) {
    throw new Error("Error retrieving or creating cart")
  }

  // A kosar-visszajelzesek az oldal nyelven (az elso utvonal-szegmens a countryCode-ban).
  const t = await vevoiForditas(localeOf(countryCode))
  let tetel: KosarbaTetel = { kind: "teljes", mennyiseg: quantity }
  if (rendelesiMaximum !== null) {
    const sorok = await retrieveCart(cart.id, "id,*items")
    const kosarban = (sorok?.items ?? [])
      .filter((sor) => sor.variant_id === variantId)
      .reduce((osszeg, sor) => osszeg + Number(sor.quantity), 0)
    tetel = kosarbaTehetoMennyiseg(
      {
        kert: quantity,
        rendelesiMaximum,
        kosarban,
      },
      t,
    )
    if (tetel.kind === "tele") return { ok: false, uzenet: tetel.uzenet }
  }

  /*
    A LATOGATONKENTI KORLAT (V2.3 S2b; barracuda, #703 review, 2. pont). Csak az UJ foglalas
    szamit: egy egyedi darab, amin meg nincs foglalas. A sajat kosarba ujra tett darab nem
    foglal ujra, a masik kosarban allot pedig a bolt utasitja el, tehat egyik sem fogy a keretbol.
    A lekerdezes hibaja nem korlatoz (`null`): a bolt kosaranketi korlatja akkor is all.
  */
  const foglalas = await foglalasLekerdezes([variantId], cart.id)
  const darab = foglalas?.on
    ? foglalas.pieces.find((p) => p.variant_id === variantId)
    : undefined
  if (
    darab?.unique &&
    !darab.hold &&
    !(await engedelyezett(foglalasKorlat, latogatoKulcs(await keresFejlecek())))
  )
    return { ok: false, uzenet: t("product.holdVisitorLimit") }

  const headers = {
    ...(await getAuthHeaders()),
  }

  try {
    await sdk.store.cart.createLineItem(
      cart.id,
      {
        variant_id: variantId,
        quantity: tetel.mennyiseg,
      },
      {},
      headers,
    )
  } catch (hiba) {
    const allapot = hibaAllapota(hiba)
    console.error(
      "A kosárba tétel nem sikerült:",
      allapot ?? "(nincs állapotkód)",
      hiba instanceof Error ? hiba.message : String(hiba),
    )
    // V2.3: a foglalas harom elutasitasa sajat mondatot kap, minden mas a mai ket mondatot
    const foglalasMondat = kosarbaElutasitasMondat(
      hiba instanceof Error ? hiba.message : String(hiba),
      t,
    )
    return { ok: false, uzenet: foglalasMondat ?? kosarUzenet(allapot, t) }
  }

  const cartCacheTag = await getCacheTag("carts")
  updateTag(cartCacheTag)

  const fulfillmentCacheTag = await getCacheTag("fulfillment")
  updateTag(fulfillmentCacheTag)

  return tetel.kind === "vagott"
    ? { ok: true, megjegyzes: tetel.megjegyzes }
    : { ok: true }
}

/**
 * A MENNYISEG-MODOSITAS EREDMENYE, NEM KIVETEL.
 *
 * Ugyanaz az alak, mint a `KedvezmenyEredmeny`, es ugyanazert: egy DOBOTT hiba
 * uzenetet a Next lecsereli a szerver-muvelet hataran, egy VISSZAADOTT ertek
 * valtozatlanul atmegy rajta. A reszletes indoklas a `kosar-uzenet.ts`
 * fejlecben all.
 */
export type KosarEredmeny =
  { ok: true; megjegyzes?: string } | { ok: false; uzenet: string }

/** A keves keszlet mondata a darabszam csokkentesere ker: ha a kosar valtozott, mar nem all (6f5b8911). */
const kevesUzenetLevetele = async (kosarId: string) => {
  if ((await getPenztarUzenet(kosarId)) === "elengedveKeves")
    await removePenztarUzenet()
}

export async function updateLineItem({
  lineId,
  quantity,
}: {
  lineId: string
  quantity: number
}): Promise<KosarEredmeny> {
  /*
    A KET HIANYZO AZONOSITO TOVABBRA IS DOB, ES EZ SZANDEKOS.

    Ezek nem a vevo hibai, hanem a mieink: ha idaig eljut a hivas `lineId` vagy
    kosar nelkul, akkor a lap allapota romlott el. Egy vevonek szolo mondat
    elfedne egy programhibat -- itt a dobas a helyes, mert az lathato marad a
    naploban.
  */
  if (!lineId) {
    throw new Error("Missing lineItem ID when updating line item")
  }

  const cartId = await getCartId()

  if (!cartId) {
    throw new Error("Missing cart ID when updating line item")
  }

  const headers = {
    ...(await getAuthHeaders()),
  }

  try {
    await sdk.store.cart.updateLineItem(
      cartId,
      lineId,
      { quantity },
      {},
      headers,
    )
  } catch (hiba) {
    const allapot = hibaAllapota(hiba)
    // A VALODI OK A SZERVER NAPLOJABAN MARAD: a vevo elol elvesszuk, magunk
    // elol nem.
    console.error(
      "A kosár mennyiségének módosítása nem sikerült:",
      allapot ?? "(nincs állapotkód)",
      hiba instanceof Error ? hiba.message : String(hiba),
    )
    return { ok: false, uzenet: kosarUzenet(allapot) }
  }

  await kevesUzenetLevetele(cartId)

  const cartCacheTag = await getCacheTag("carts")
  updateTag(cartCacheTag)

  const fulfillmentCacheTag = await getCacheTag("fulfillment")
  updateTag(fulfillmentCacheTag)

  return { ok: true }
}

export async function deleteLineItem(lineId: string) {
  if (!lineId) {
    throw new Error("Missing lineItem ID when deleting line item")
  }

  const cartId = await getCartId()

  if (!cartId) {
    throw new Error("Missing cart ID when deleting line item")
  }

  const headers = {
    ...(await getAuthHeaders()),
  }

  await sdk.store.cart
    .deleteLineItem(cartId, lineId, {}, headers)
    .then(async () => {
      await kevesUzenetLevetele(cartId)

      const cartCacheTag = await getCacheTag("carts")
      updateTag(cartCacheTag)

      const fulfillmentCacheTag = await getCacheTag("fulfillment")
      updateTag(fulfillmentCacheTag)
    })
    .catch(medusaError)
}

/**
 * A PENZTAR LEPESEINEK EREDMENYE -- ERTEK, NEM KIVETEL.
 *
 * Ugyanaz az alak, mint a `KedvezmenyEredmeny`, es ugyanazert: egy DOBOTT hiba
 * uzenetet a Next lecsereli a szerver-muvelet hataran, egy VISSZAADOTT ertek
 * valtozatlanul atmegy rajta. A reszletes indoklas a `penztar-uzenet.ts`
 * fejlecben all.
 */
export type PenztarEredmeny =
  | { ok: true }
  | {
      ok: false
      /** a magyar mondat (a naplónak és a régi hívóknak) */
      uzenet: string
      /** a mondat szótár-kulcsa: a böngésző ezt írja ki a lap nyelvén, ha van */
      kod?: Key
      /** a mondat helyőrzői (a foglalt darab neve), ha a kulcs kér ilyet */
      parameterek?: Record<string, string>
    }

export async function setShippingMethod({
  cartId,
  shippingMethodId,
  data,
}: {
  cartId: string
  shippingMethodId: string
  /**
   * A szallitasi mod sajat adata, a Foxpost-csomagpontnal kotelezo
   * (`foxpostSzallitasiAdat`): a backend enelkul elutasitja a modot.
   */
  data?: Record<string, unknown>
}): Promise<PenztarEredmeny> {
  const headers = {
    ...(await getAuthHeaders()),
  }

  try {
    await sdk.store.cart.addShippingMethod(
      cartId,
      { option_id: shippingMethodId, ...(data ? { data } : {}) },
      {},
      headers,
    )
  } catch (hiba) {
    const allapot = hibaAllapota(hiba)
    // A VALODI OK A SZERVER NAPLOJABAN MARAD: a vevo elol elvesszuk, magunk
    // elol nem.
    console.error(
      "A szállítási mód beállítása nem sikerült:",
      allapot ?? "(nincs állapotkód)",
      hiba instanceof Error ? hiba.message : String(hiba),
    )
    return {
      ok: false,
      uzenet: szallitasUzenet(allapot),
      kod: szallitasUzenetKod(allapot),
    }
  }

  const cartCacheTag = await getCacheTag("carts")
  updateTag(cartCacheTag)

  return { ok: true }
}

/*
  A VALASZ OBJEKTUMOT EDDIG SEM OLVASTA SENKI, ES EZT MERTEM, NEM FELTETELEZTEM.

  A fuggveny korabban az SDK valaszat adta vissza. Mindket hivohelye (a
  `checkout/components/payment` ket agan) csupasz `await`-tel hivja, ertekadas
  nelkul -- a komponens az aktiv munkamenetet a kosarbol olvassa ujra, nem
  innen. Ezert a visszateresi ertek cserejevel semmi nem vesz el.
*/
export async function initiatePaymentSession(
  cart: HttpTypes.StoreCart,
  data: HttpTypes.StoreInitializePaymentSession,
): Promise<PenztarEredmeny> {
  const headers = {
    ...(await getAuthHeaders()),
  }

  // BACK FROM THE BANK, THEN ANOTHER WAY TO PAY: a split made for a shared card payment is undone first, and the buyer is
  // told. No new session on half a cart: if that fails, the change stops here.
  const vissza = await stripeVisszarendezesHivas(cart.id)
  if (vissza === "sikertelen") {
    return {
      ok: false,
      uzenet: fizetesHibaUzenet(undefined),
      kod: fizetesHibaKod(undefined),
    }
  }
  if (vissza === "elengedve") {
    await setPenztarUzenet(cart.id, "visszakerult")
    updateTag(await getCacheTag("carts"))
  }

  try {
    await sdk.store.payment.initiatePaymentSession(cart, data, {}, headers)
  } catch (hiba) {
    const allapot = hibaAllapota(hiba)
    console.error(
      "A fizetési munkamenet indítása nem sikerült:",
      allapot ?? "(nincs állapotkód)",
      hiba instanceof Error ? hiba.message : String(hiba),
    )
    return {
      ok: false,
      uzenet: fizetesHibaUzenet(hiba),
      kod: fizetesHibaKod(hiba),
    }
  }

  const cartCacheTag = await getCacheTag("carts")
  updateTag(cartCacheTag)

  return { ok: true }
}

/**
 * A KEDVEZMENYKOD VALASZA -- ERTEK, NEM KIVETEL.
 *
 * === A MERT HIBA (b4ea279c) ===
 *
 * Egy ervenytelen kod bekuldesere a vevo EZT latta a kod-mezo alatt, angolul:
 *
 *   "An error occurred in the Server Components render. The specific message is
 *    omitted in production builds to avoid leaking sensitive details..."
 *
 * Merve a kitelepitett lapon (2026-09-14): a szoveg a `discount-error-message`
 * jelolon BELUL all, tehat a komponens sajat hibauzenet-helyerol jon -- nem
 * valahonnan a lap mogul.
 *
 * === AZ OK, ES MIERT NEM A HIBAKEZELES HIANYA ===
 *
 * Ez a fajl `"use server"`: minden exportalt fuggvenye SZERVER-MUVELET. Egy
 * szerver-muveletben DOBOTT hiba uzenete a produkcios buildben NEM jut el a
 * klienshez -- a Next lecsereli a fenti altalanos szovegre, es csak egy
 * `digest` azonositot ad melle. A komponens ezt a lecserelt szoveget kapta meg
 * `e.message`-kent, es azt rajzolta ki.
 *
 * A hibakezeles tehat MEGVOLT (a hivo `try/catch`-elt, es volt hova irnia); a
 * HATARON veszett el az uzenet. Ezert a javitas nem egy ujabb elkapas, hanem
 * az, hogy a muvelet ERTEKKEL ter vissza -- egy visszaadott objektum atmegy a
 * hataron, egy kivetel uzenete nem.
 *
 * === MIERT NEM A MEDUSA UZENETET ADJUK TOVABB ===
 *
 * Epp ez a kartya szol arrol, hogy belso reszlet ne kerüljön a vevo ele. A
 * Medusa uzenete angol, es a rendszer belsejerol beszel. Ezert KET magyar
 * mondat all a helyen, es a valasztast a HTTP-allapot donti el, nem a szoveg:
 *
 *   4xx  a kerest utasitottak el -> a KOD a baj: "nem ervenyes"
 *   egyeb (5xx, halozat, semmi)  -> NEM a kod a baj: "most nem ellenorizheto"
 *
 * A ketto szetvalasztasa nem finomkodas: egy halozati hibara azt mondani, hogy
 * "ervenytelen a kod", HAZUGSAG -- a vevo eldobna egy jo kodot.
 *
 * AMIT NEM TUDTAM MEGMERNI, ES EZERT ALL ITT TARTOMANY, NEM PONTOS KOD: hogy a
 * Medusa pontosan milyen allapottal utasitja el az ismeretlen kodot (400 vagy
 * 404), azt kulon nem tudtam lekerdezni -- a `/store` vegpontokhoz publikalhato
 * kulcs kell, es az a kiszolgalt lapban nincs benne. A 4xx/egyeb vagas ettol
 * fuggetlenul helyes, es a kitelepites utan a valaszbol latszik majd, melyik ag
 * sul el.
 *
 * A VALODI OK A SZERVER NAPLOJABAN MARAD (`console.error` lent): a vevo elol
 * elvesszuk, magunk elol nem.
 */
/**
 * A hiba szotar-kulcs (kartya 7bfca4eb): a kliens a feluliirast hordozo forditoval rajzolja (`useTranslateFor`), tehat a vevo a sajat
 * nyelven es az OS-ben atirt mondatot latja. A `szerverUzenet` a webshop sajat, vevonek szant mondata (az ajandekkartya 409-e):
 * ha van, az all ott.
 */
export type KedvezmenyEredmeny =
  /**
   * `elfogadva`: a kosáron MARADT kódok a művelet után (a szerver válaszából). A Medusa a nem alkalmazható kódot (például a
   * szállítási módra nem szóló kupont) hiba nélkül eldobja, ezért a siker nem jelenti, hogy a kód a kosáron van; ha a válasz
   * nem hozta, a mező hiányzik, és a hívó nem állíthat semmit a kódról.
   */
  | { ok: true; elfogadva?: string[] }
  | { ok: false; kod: Key; szerverUzenet?: string }

export async function applyPromotions(
  codes: string[],
): Promise<KedvezmenyEredmeny> {
  const cartId = await getCartId()

  if (!cartId) {
    // NEM DOBAS: ugyanaz a hatar, ugyanaz a veszteseg. A kosar nelkuli allapot
    // a vevo szemszogebol ugyanaz, mint egy sikertelen ellenorzes.
    return { ok: false, kod: kedvezmenyUzenet(undefined) }
  }

  // the shop counts code tries per caller; without the visitor's key every guest is the storefront server (card bfd9d55d)
  // the sign-in forms' key: an IPv6 caller is its /64, so rotating addresses inside one stays one caller
  const latogato = await keresFejlecek()
    .then((fejlecek) => latogatoCimKulcs(fejlecek.get("x-real-ip")))
    .catch(() => null)
  const headers = {
    ...(await getAuthHeaders()),
    ...(latogato ? { "x-acropora-visitor": latogatoLenyomat(latogato) } : {}),
  }

  let elfogadva: string[] | undefined
  try {
    const valasz = await sdk.store.cart.update(
      cartId,
      { promo_codes: codes },
      { fields: "id,*promotions" },
      headers,
    )
    const promotions = valasz?.cart?.promotions
    if (Array.isArray(promotions)) {
      elfogadva = promotions
        .map((p) => p.code)
        .filter((c): c is string => typeof c === "string")
    }
  } catch (hiba) {
    const allapot = hibaAllapota(hiba)
    // A VALODI OK A SZERVER NAPLOJABAN MARAD: a vevo elol elvesszuk, magunk
    // elol nem.
    console.error(
      "A kedvezménykód alkalmazása nem sikerült:",
      allapot ?? "(nincs állapotkód)",
      hiba instanceof Error ? hiba.message : String(hiba),
    )
    return { ok: false, kod: kedvezmenyHibaUzenet(hiba) }
  }

  const cartCacheTag = await getCacheTag("carts")
  updateTag(cartCacheTag)

  const fulfillmentCacheTag = await getCacheTag("fulfillment")
  updateTag(fulfillmentCacheTag)

  return { ok: true, ...(elfogadva ? { elfogadva } : {}) }
}

/*
 * AZ AJANDEKKARTYA (kartya 495c0007), UJ KODKENT, ahogy az itt allt jegyzet kerte: a starter harom ures, kikommentelt
 * fuggvenye (applyGiftCard, removeDiscount, removeGiftCard) 2026-09-07-en torlodott, mert a parametereik miatt a lint
 * pirosra vitte volna a kaput. Ezek a webshop sajat vegpontjat hivjak (/store/carts/:id/gift-card): a kod
 * kosar-joviras lesz, a kartyarol a webshop csak a rendeles leadasakor von le. Nem dobnak, mint az applyPromotions:
 * eredmenyt adnak vissza, a vevonek szant mondattal (`ajandekkartyaUzenet`).
 */
export async function applyGiftCard(code: string): Promise<KedvezmenyEredmeny> {
  return giftCardRequest("POST", { code })
}

export async function removeGiftCard(): Promise<KedvezmenyEredmeny> {
  return giftCardRequest("DELETE")
}

async function giftCardRequest(
  method: "POST" | "DELETE",
  body?: { code: string },
): Promise<KedvezmenyEredmeny> {
  const cartId = await getCartId()
  if (!cartId) return { ok: false, ...ajandekkartyaUzenet(undefined) }
  const headers = { ...(await getAuthHeaders()) }
  // a hibakodot a torzsbol olvassuk (`boltKeres`): az SDK a `code` mezot nem viszi a kirakatig, a vevo a kod szerinti szotar-mondatot kapja
  const valasz = await boltKeres({
    boltCime: BOLT_CIME,
    kulcs: BOLT_KULCS,
    ut: `/store/carts/${cartId}/gift-card`,
    method,
    headers,
    ...(body ? { body } : {}),
  })
  if (!valasz.ok) {
    console.error(
      "Az ajándékkártya kezelése nem sikerült:",
      valasz.allapot ?? "(nincs állapotkód)",
      valasz.kod ?? "(nincs kód)",
      valasz.uzenet ?? "",
    )
    return { ok: false, ...ajandekkartyaUzenet(valasz.allapot, valasz.kod) }
  }
  updateTag(await getCacheTag("carts"))
  return { ok: true }
}

/** Amit a vevo az ajandekkartya oldalan valasztott (fc2b3d19, S4); a webshop ellenorzi (S1). */
export type AjandekkartyaValasztas = {
  design_id: string
  amount: number
  message: string
  from_name: string
  recipient_email: string | null
  to_self: boolean
  /** UTC ISO; null: amint kifizette. */
  send_at: string | null
}

/**
 * AZ AJANDEKKARTYA A KOSARBA (fc2b3d19, S4): kosar, ha meg nincs, aztan a webshop sajat vegpontja (S1), ami a kosar korabbi
 * kartyajat csereli. A hiba szotar-kulcs, a webshop kodja szerint; a valodi ok a szerver naplojaba megy. Siker utan a penztar cim
 * lepese jon: szallitas nincs, a cim a szamlazasi cim.
 */
export async function ajandekkartyaKosarba(
  countryCode: string,
  valasztas: AjandekkartyaValasztas,
): Promise<{ ok: false; kod: Key }> {
  const cart = await getOrSetCart(countryCode)
  const headers = { ...(await getAuthHeaders()) }
  const valasz = await boltKeres({
    boltCime: BOLT_CIME,
    kulcs: BOLT_KULCS,
    ut: `/store/carts/${cart.id}/gift-card-purchase`,
    method: "POST",
    headers,
    body: valasztas,
  })
  if (!valasz.ok) {
    console.error(
      "Az ajándékkártya kosárba tétele nem sikerült:",
      valasz.allapot ?? "(nincs állapotkód)",
      valasz.kod ?? "(nincs kód)",
      valasz.uzenet ?? "",
    )
    return { ok: false, kod: ajandekkartyaVasarlasUzenet(valasz.kod) }
  }
  updateTag(await getCacheTag("carts"))
  redirect(`/${countryCode}/checkout?step=address`)
}

/**
 * A `useActionState` alaku burkolat a kedvezmenykod urlapjahoz.
 *
 * === AMI ITT ALLT, ES MIERT VOLT HALOTT (acrobot lelete, 2026-09-14) ===
 *
 * A torzs egy `try/catch` volt az `applyPromotions` korul, es a `catch` ag adta
 * vissza a hibauzenetet. A #371 ota az `applyPromotions` MAR NEM DOB: eredmenyt
 * ad vissza. Vagyis az az ag soha nem sult volna el, es a fuggveny hiba eseten
 * `undefined` erteket adott volna -- URES hibauzenetet a feluleten, miközben a
 * kod ranezesre kezelinek latszott.
 *
 * Ma nincs egyetlen hivoja sem (merve az egesz `apps` fan: csak ez a
 * definicio). Vagyis MOST nem ront el semmit -- de aki egyszer rakoti egy
 * urlapra, pontosan a nema ures uzenetet kapta volna.
 *
 * Nem toroltem, hanem OSSZEKOTOTTEM: a mezo mar letezik (`uzenet`), csak senki
 * nem olvasta ki. Egy torles ugyanezt a fuggvenyt irattatna meg ujra a
 * kovetkezo urlapnal.
 */
export async function submitPromotionForm(
  currentState: unknown,
  formData: FormData,
): Promise<Key | undefined> {
  const code = formData.get("code") as string
  const eredmeny = await applyPromotions([code])

  // a hiba szotar-kulcs: a hivo forditja a sajat nyelven, az OS feluliirasaval (kartya 7bfca4eb)
  return eredmeny.ok ? undefined : eredmeny.kod
}

// TODO: Pass a POJO instead of a form entity here
export async function setAddresses(currentState: unknown, formData: FormData) {
  try {
    if (!formData) {
      throw new Error("No form data found when setting addresses")
    }
    const cartId = getCartId()
    if (!cartId) {
      throw new Error("No existing cart found when setting addresses")
    }

    const data = {
      shipping_address: {
        first_name: formData.get("shipping_address.first_name"),
        last_name: formData.get("shipping_address.last_name"),
        address_1: formData.get("shipping_address.address_1"),
        address_2: "",
        company: formData.get("shipping_address.company"),
        postal_code: formData.get("shipping_address.postal_code"),
        city: formData.get("shipping_address.city"),
        country_code: formData.get("shipping_address.country_code"),
        province: formData.get("shipping_address.province"),
        phone: formData.get("shipping_address.phone"),
      },
      email: formData.get("email"),
      // A FormData ertekei `FormDataEntryValue | null` tipusuak, tehat ez
      // VALODI allitas, nem tipus-javitas. Az `as unknown as` alak ugyanazt
      // teszi, mint az `as any`, csak KIMONDJA, hogy ket lepeses allitas.
      // A cim-adat rendes tipusositasa a penztar munkaja, nem ezé az agé.
    } as unknown as HttpTypes.StoreUpdateCart

    const sameAsBilling = formData.get("same_as_billing")
    if (sameAsBilling === "on") data.billing_address = data.shipping_address

    if (sameAsBilling !== "on")
      data.billing_address = {
        first_name: formData.get("billing_address.first_name"),
        last_name: formData.get("billing_address.last_name"),
        address_1: formData.get("billing_address.address_1"),
        address_2: "",
        company: formData.get("billing_address.company"),
        postal_code: formData.get("billing_address.postal_code"),
        city: formData.get("billing_address.city"),
        country_code: formData.get("billing_address.country_code"),
        province: formData.get("billing_address.province"),
        phone: formData.get("billing_address.phone"),
        // UGYANAZ AZ ALLITAS, MINT A SZALLITASI CIMNEL, ES A SAJAT
        // VALTOZTATASOM TETTE SZUKSEGESSE.
        //
        // Amig a fenti objektum `as any` volt, a `data` tipusa is az volt, es
        // ez a hozzarendeles semmit nem ellenorzott. Az `as unknown as`
        // bevezetesevel a `data` TIPUST kapott, es a `FormData` ertekei
        // (`FormDataEntryValue | null`) itt kilenc TS2322-t adtak.
        //
        // A helyes javitas a `FormData` ertekeinek rendes kezelese lenne, de
        // az MEGVALTOZTATNA a viselkedest (a `null` ures szoveggé valna), es
        // az a penztar munkaja. Amig az nincs meg, ez a sor ugyanazt az
        // allitast teszi, mint a szallitasi cim -- se tobbet, se kevesebbet.
      } as unknown as NonNullable<HttpTypes.StoreUpdateCart["billing_address"]>

    /*
      A CEGES VASARLAS ADOSZAMA (kartya c977aed2): a cim `metadata.tax_id` kulcsara kerul, ezt olvassa az OS a szamlazashoz.
      Magananszemelynel `tax_id: null`, hogy egy korabbi kitoltes ne maradjon a cimen. A hiba az urlap hibasora (a bongeszo a
      mezon nyelvfuggo szoveget mutat, ez a szerver vedelme).
    */
    const ceges = cegesAdatok(formData)
    if (!ceges.ok) {
      // the page's language, with the OS override (card 7bfca4eb): the form carries the page's own segment (`en-hu` on the English checkout)
      const t = await vevoiForditas(
        localeOf(String(formData.get("page_segment") ?? "")),
      )
      return t(ceges.kod)
    }
    const metadata = cimMetadata(ceges.adoszam)
    data.shipping_address = {
      ...(data.shipping_address as object),
      metadata,
    } as NonNullable<HttpTypes.StoreUpdateCart["shipping_address"]>
    data.billing_address = {
      ...(data.billing_address as object),
      metadata,
    } as NonNullable<HttpTypes.StoreUpdateCart["billing_address"]>
    await updateCart(data)
  } catch (e) {
    // `unknown`, nem `any`: egy nem-Error dobasnal a `.message` eddig
    // CSENDBEN `undefined`-ot adott vissza, es a felulet ures hibauzenetet
    // mutatott volna.
    return e instanceof Error ? e.message : String(e)
  }

  // THE LANGUAGE STAYS (the form carries the page's own segment: `en-hu` on the English checkout); the country is the address's, as before
  // a csak ajandekkartyat tarto kosar (fc2b3d19, S4): nincs mit szallitani, a fizetes jon
  const kovetkezo = formData.get("digitalis") === "1" ? "payment" : "delivery"
  redirect(
    `/${segmentInLanguageOf(
      String(formData.get("shipping_address.country_code")),
      formData.get("page_segment"),
    )}/checkout?step=${kovetkezo}`,
  )
}

/**
 * A RENDELES LEADASA. Sikernel NEM TER VISSZA: atiranyit a visszaigazolo lapra.
 *
 * === KET KIMENET, ES AZ EGYIK NEM ERTEK ===
 *
 *   sikeres rendeles   `redirect(...)` -- a Next sajat vezerlest dob, ez NEM
 *                      hiba, es szandekosan megy at minden `catch` agon
 *   minden mas         `PenztarEredmeny`, tehat ERTEK
 *
 * A masodik a valtozas: eddig `medusaError`-on at DOBOTT, es a hivo komponens
 * a kivetel `message` erteket rajzolta ki -- amit produkcioban a Next mar
 * lecserelt egy angol mentoszovegre. A reszletes indoklas a `penztar-uzenet.ts`
 * fejlecben all.
 *
 * === A MASIK HIVO, ES AMIERT A VISELKEDESE NEM VALTOZIK ===
 *
 * A `app/api/payment-return` utvonal-kezelo is ezt hivja. Ott a hibas ag
 * korabban a `catch`-be esett, es onnan ment a `cart?error=order_failed`
 * cimre; ma ugyanoda esik at a fuggveny VEGEN allo ugyanarra a sorra. A ket ut
 * celja beture azonos, tehat a kulso viselkedes valtozatlan -- a `catch` pedig
 * ott marad, mert a `redirect` vezerlo-dobasat tovabbra is at kell engednie.
 */
/**
 * AZ ASZF ELFOGADASA A KOSARRA KERUL, A FIZETES INDITASA ELOTT (kartya
 * 4a2b252d; barracuda merese, 5370/5371), DE A REKORDOT A SZERVER IRJA (audit
 * A4, barracuda specifikacioja).
 *
 * Eddig a kirakat allitotta ossze a rekordot es a Medusa gyari `cart.update`
 * hivasaval tette a kosar metaadatara, tehat a kosar azonositojanak birtokaban
 * barki tetszoleges idopontot es verziot irhatott oda. Mostantol a kirakat csak
 * annyit mond, hogy a vevo elfogadja (`POST /store/carts/:id/aszf-elfogadas`):
 * az idopont a szerver ora, a verzio es a dokumentum a szerver beallitasa, a
 * kosar tobbi metaadata erintetlen marad. A gyari kosar-iras metaadatot mar
 * nem fogad el.
 *
 * A rekordot a Medusa viszi at a rendelesre (`completeCartWorkflow`, core-flows
 * 2.20.1 complete-cart.js:454: `metadata: cart.metadata`), a vegyes kosar bolti
 * felere a hatter bontasa (`split-completion-operations.ts`).
 *
 * AZERT A FIZETES ELOTT, ES NEM A LEADASKOR: vegyes kosarnal a bontas mar a
 * kozos fizetes inditasakor (`stripe-start`) megtortenik, es a bolti kosar
 * abbol orokli, ami akkor a fo kosaron all.
 *
 * A Fogyasztobarat-kapcsolo bekapcsolva a hatter a Fogyasztobarat dokumentumat
 * rogziti (forras, hatalydatum, lenyomat), kikapcsolva a mai bolt ASZF-jet; a
 * kirakat ket kapcsoloja es a hatter kapcsoloja egyutt valtozik (a hatter
 * `.env.template` fajlja). A rekord a hatter dokumentuma, tehat itt nincs mas
 * dolgunk, mint a vegpontot hivni: a korabbi „bekapcsolva nem hivjuk” ag a 501
 * ideje volt.
 */
export async function rogzitsAszfElfogadast(
  cartId?: string,
): Promise<PenztarEredmeny> {
  const id = cartId || (await getCartId())
  if (!id)
    return {
      ok: false,
      uzenet: ASZF_ROGZITES_HIBA,
      kod: ASZF_ROGZITES_HIBA_KOD,
    }
  try {
    await sdk.client.fetch(`/store/carts/${id}/aszf-elfogadas`, {
      method: "POST",
      body: aszfElfogadasTorzs(),
      headers: { ...(await getAuthHeaders()) },
    })
    updateTag(await getCacheTag("carts"))
    return { ok: true }
  } catch {
    return {
      ok: false,
      uzenet: ASZF_ROGZITES_HIBA,
      kod: ASZF_ROGZITES_HIBA_KOD,
    }
  }
}

/**
 * A VEVO KET MEGJEGYZESE A KOSARRA (kartya d3b54954), a szallitasi lepes
 * vegen. Sajat hatter-vegpont, nem a nyers `cart.update`: az csak ezt a ket
 * kulcsot irja, vagja es hosszra korlatozza, a kosar tobbi metaadatahoz (ASZF,
 * bontas) nem enged hozzaferest.
 */
export async function mentsMegjegyzeseket(
  cartId: string,
  torzs: { customer_note?: string | null; carrier_note?: string | null },
): Promise<PenztarEredmeny> {
  try {
    await sdk.client.fetch(`/store/cart-notes/${cartId}`, {
      method: "POST",
      body: torzs,
      headers: { ...(await getAuthHeaders()) },
    })
    updateTag(await getCacheTag("carts"))
    return { ok: true }
  } catch {
    return {
      ok: false,
      uzenet: MEGJEGYZES_MENTES_HIBA,
      kod: MEGJEGYZES_MENTES_HIBA_KOD,
    }
  }
}

/** A tarolt cim visszairhato alakja a telefonszammal: a kosar frissitese a teljes cimet irja. */
const cimTelefonnal = (
  cim: HttpTypes.StoreCartAddress,
  telefon: string,
): HttpTypes.StoreAddAddress => ({
  first_name: cim.first_name ?? "",
  last_name: cim.last_name ?? "",
  address_1: cim.address_1 ?? "",
  address_2: cim.address_2 ?? "",
  company: cim.company ?? "",
  postal_code: cim.postal_code ?? "",
  city: cim.city ?? "",
  country_code: cim.country_code ?? "",
  province: cim.province ?? "",
  phone: telefon,
  ...(cim.metadata ? { metadata: cim.metadata } : {}),
})

/**
 * A FUTARNAK SZANT TELEFONSZAM A SZALLITASI CIMRE (kartya 125456f5): a Szallitas lepes keri be, ha a cim lepesen kimaradt.
 * HA A KET CIM EGYEZETT, a szam a szamlazasi cimre is rakerul (a sajat metaadataval, adoszam): kulonben a "megegyezik a
 * szamlazasi cim" pipa a cim lepesre visszaterve magatol kikapcsolna, es egy kesobbi cimjavitas a szamlat a regi cimen hagyna
 * (barracuda, #1311). Eltero szamlazasi cimhez nem nyulunk.
 */
export async function mentsSzallitasiTelefont(
  cartId: string,
  telefon: string,
): Promise<PenztarEredmeny> {
  const kosar = await retrieveCart(
    cartId,
    "id,*shipping_address,*billing_address",
  ).catch(() => null)
  const cim = kosar?.shipping_address
  if (!cim || !hasznalhatoTelefon(telefon)) {
    return {
      ok: false,
      uzenet: TELEFON_MENTES_HIBA,
      kod: TELEFON_MENTES_HIBA_KOD,
    }
  }
  const szam = telefon.trim()
  const szamlazasi = kosar.billing_address
  try {
    await sdk.store.cart.update(
      cartId,
      {
        shipping_address: cimTelefonnal(cim, szam),
        ...(szamlazasi && compareAddresses(cim, szamlazasi)
          ? { billing_address: cimTelefonnal(szamlazasi, szam) }
          : {}),
      },
      {},
      { ...(await getAuthHeaders()) },
    )
    updateTag(await getCacheTag("carts"))
    return { ok: true }
  } catch {
    return {
      ok: false,
      uzenet: TELEFON_MENTES_HIBA,
      kod: TELEFON_MENTES_HIBA_KOD,
    }
  }
}

/**
 * A VEVO NYELVE A KOSARRA (kartya d5c6befd): a webshop levelei (es a szamla
 * levele) azon a nyelven mennek, amelyiken a vevo a fizetes inditasakor a
 * lapot latta. Sajat hatter-vegpont (`POST /store/cart-locale/:id`), nem a
 * nyers `cart.update`: az csak ezt az egy kulcsot irja, es csak `hu`-t vagy
 * `en`-t fogad el.
 *
 * A HIBA NEM ALLITJA MEG A FIZETEST. A nyelv nem jogi rekord, mint az ASZF:
 * ha a mentes elmarad, a rendeles magyar levelet kap (a regi rendelesek
 * alapertelmezese), a vevo pedig fizethet. A visszateres ezert csak jelzi,
 * hogy sikerult-e; a hivo nem all meg rajta.
 */
export async function mentsRendelesiNyelvet(
  cartId: string,
  locale: Locale,
): Promise<{ ok: boolean }> {
  try {
    await sdk.client.fetch(`/store/cart-locale/${cartId}`, {
      method: "POST",
      body: { locale },
      headers: { ...(await getAuthHeaders()) },
    })
    updateTag(await getCacheTag("carts"))
    return { ok: true }
  } catch {
    // NEM NEMA: ha egy angol vevo emiatt kap magyar levelet, a naplobol latszik
    // (barracuda, #644). Se azonosito, se vevoadat nem kerul bele.
    console.warn("A vevő nyelvének mentése a kosárra nem sikerült.")
    return { ok: false }
  }
}

/** Whether the shop sends its letters at all (`/health/mail-redirect`); unknown reads as no, so nothing is promised. */
const boltLevelez = async (): Promise<boolean> =>
  sdk.client
    .fetch<{ mail_on?: boolean }>("/health/mail-redirect", {
      cache: "no-store",
    })
    .then((allapot) => allapot?.mail_on === true)
    .catch(() => false)

export async function placeOrder(
  cartId?: string,
  // the page's own first path segment (`en-hu` on the English checkout): the language of the pages this redirects to
  oldalSzegmens?: string,
  // a kartyafizetes MEGEROSITESE UTAN: ha a leadas elbukik, a zarolas (es vegyes kosarnal a bontas) nem maradhat
  // `gombNelkul`: senki nem nyomott gombot (3DS-visszateres), tehat csak erre a fizetesre adhato le
  opciok?: {
    megerositettKartya?: boolean
    // the total beside the pressed button: the shop places nothing at another one (6007ea6d)
    latottOsszeg?: number
    gombNelkul?: { paymentIntent: string }
  },
): Promise<PenztarEredmeny> {
  const id = cartId || (await getCartId())

  if (!id) {
    // NEM DOBAS: kosar nelkul a vevo szamara ugyanaz a helyzet, mint egy
    // elutasitott rendelesnel, es a penztar-lap mar ugyis atiranyit.
    return {
      ok: false,
      uzenet: rendelesUzenet(undefined),
      kod: rendelesUzenetKod(undefined),
    }
  }

  const fizetesMegvaltozott: PenztarEredmeny = {
    ok: false,
    uzenet:
      "A fizetés időközben megváltozott, ezért a rendelést nem adtuk le. Ellenőrizd a kosarat és a fizetési módot, majd nyomd meg a Megrendel gombot.",
    kod: "checkoutPayment.errPaymentChanged",
  }
  /*
    Another cart since the page was drawn (another tab): that one was never confirmed, and placing the old one would drop it.
    Most often the old cart has become an order by then (the other tab, or the webhook), so "it was not placed" would send the
    buyer to order it again: the sentence says it is being checked, on the step drawn for the new cart.
  */
  if (opciok?.gombNelkul) {
    const mostani = await getCartId()
    if (mostani && mostani !== id) {
      const levelez = await boltLevelez()
      await setPenztarUzenet(
        mostani,
        levelez ? "masikKosar" : "masikKosarLevelNelkul",
      )
      updateTag(await getCacheTag("carts"))
      return levelez
        ? {
            ok: false,
            uzenet:
              "Közben új kosarat kezdtél. Az előző kosárhoz tartozó fizetésedet ellenőrizzük: ha a rendelés létrejött, e-mailben elküldjük. Ne rendeld meg újra.",
            kod: "checkoutPayment.otherCartStarted",
          }
        : {
            ok: false,
            uzenet:
              "Közben új kosarat kezdtél. Az előző kosárhoz tartozó fizetésedet ellenőrizzük. Ne rendeld meg újra: ha kérdésed van, írj nekünk.",
            kod: "checkoutPayment.otherCartStartedNoMail",
          }
    }
  }

  // the last attempt's sentence does not stay beside the new one
  await removePenztarUzenet()

  const headers = {
    ...(await getAuthHeaders()),
  }

  // A leadas UTAN nincs kosar, amibol az orszagkodot kiolvassuk: elotte.
  const orszag = await retrieveCart(id, "id,*shipping_address")
    .then((kosar) => kosar?.shipping_address?.country_code?.toLowerCase())
    .catch(() => undefined)

  /*
    A LEADAS A BONTO UTON MEGY (P4-2a2), MINDEN KOSARNAL. Egy vegyes kosar (elo
    allat es kiszallithato tetel) ket rendeles lesz, a kiszallitott elol; minden
    mas kosar egy, pontosan ugy, mint a gyari lezarasnal. A gyari ut a vegyes
    kosarat elutasitja, tehat egyetlen utunk van.
  */
  type Leadas = {
    orders: { id: string; display_id: number | null }[]
    pending_pickup_cart_id: string | null
  }
  const bont = (): Promise<Leadas> =>
    sdk.client.fetch<Leadas>(`/store/carts/${id}/complete-split`, {
      method: "POST",
      headers,
      ...(opciok?.gombNelkul
        ? { body: { payment_intent: opciok.gombNelkul.paymentIntent } }
        : opciok?.latottOsszeg !== undefined
          ? { body: { seen_total: opciok.latottOsszeg } }
          : {}),
    })

  let valasz: Leadas | undefined
  let hiba: unknown
  let visszarendezes: Visszarendezes | undefined
  // tudjuk, hogy a kosarbol rendeles lett (a webhook leadta)
  let rendelesVan = false

  try {
    valasz = await bont()
  } catch (elso) {
    hiba = elso
    // the pickup lines came back from a dead shared payment: nothing was placed, the buyer checks the cart again
    if (elso instanceof Error && elso.message.includes("pickup_lines_back")) {
      await setPenztarUzenet(id, "visszakerult")
      updateTag(await getCacheTag("carts"))
      return {
        ok: false,
        uzenet:
          "A bolti átvételes tételeidet visszatettük a kosárba, a rendelést még nem adtuk le. Nézd meg a végösszeget és a szállítást, mielőtt megrendeled.",
        kod: "checkoutPayment.pickupLinesBack",
      }
    }
    // nothing was placed and nothing may be released: the cart's payment is someone else's choice now
    if (elso instanceof Error && elso.message.includes("payment_changed")) {
      updateTag(await getCacheTag("carts"))
      return fizetesMegvaltozott
    }
    if (opciok?.megerositettKartya) {
      /*
        MEGEROSITETT KARTYA, ELBUKOTT LEADAS (2dbd6e5f, merve a teszt bolton
        2026-12-26: 52 010 Ft zarolva maradt, rendeles nem lett, az elo allat
        eltunt a kosarbol). Visszarendezest kerunk, es a hatter a kosar ZARJA
        ALATT nezi meg, lett-e rendeles (a webhook is leadhatta): egy zar
        nelkuli olvasas egy epp futo, majd elbuko lezarast is rendelesnek lathat
        (b3ac8a37). A nem vegyes kosar zarolasa is itt enged el (9162016f).
      */
      visszarendezes = await stripeVisszarendezesHivas(id, {
        kartyaElengedes: true,
      })
      rendelesVan = visszarendezes === "leadva"
      if (rendelesVan) {
        valasz = await bont().catch((masodik) => {
          hiba = masodik
          return undefined
        })
      }
    }
  }

  if (!valasz) {
    const allapot = hibaAllapota(hiba)
    console.error(
      "A rendelés leadása nem sikerült:",
      allapot ?? "(nincs állapotkód)",
      hiba instanceof Error ? hiba.message : String(hiba),
    )
    // Egy egyedi darab kozben elkelt (V2.5): a vevo a kosarhoz kerul, ahol az ertesites all. A sikeres leadashoz hasonloan
    // `redirect` zarja, amit a fizeto gombok mar atengednek (`unstable_rethrow`).
    // A KOSAR ARA KOZBEN MEGVALTOZOTT (ae3b5c4d): a hatter ujraarazta a kosarat; a gyorsitotarazott nezetet frissitjuk, hogy az uj osszeg lasson
    // a visszarendezes (vagy a kiserlete) utan a kosar mas, mint a lapon
    if (
      arValtozottAzUzenetben(hiba) ||
      jovairasElutasitva(hiba) ||
      visszarendezes
    )
      updateTag(await getCacheTag("carts"))
    // the sentence also goes where a redrawn page finds it, the cart page included
    // too little stock, hold released: the sentence names the product (6f5b8911), here and on the redrawn page
    const keves =
      visszarendezes === "elengedve" ? kevesTermekHibabol(hiba) : null
    const fajta = rendelesVan
      ? "leadva"
      : visszarendezes === "elengedve" || visszarendezes === "sikertelen"
        ? visszarendezes
        : undefined
    if (keves) await setPenztarUzenet(id, "elengedveKeves", keves)
    else if (fajta) await setPenztarUzenet(id, fajta)
    // the redrawn checkout may be back at the delivery step, where the button that said it is gone
    else if (arValtozottAzUzenetben(hiba))
      await setPenztarUzenet(id, "arValtozott")
    // van rendeles: nem mondhatjuk, hogy nem jott letre
    if (rendelesVan)
      return {
        ok: false,
        uzenet:
          "A rendelésed létrejött, csak a visszaigazolást nem tudtuk betölteni. Ne rendeld meg újra: e-mailben is elküldjük.",
        kod: "checkoutPayment.errOrderMadeNoPage",
      }
    const elkeltek = elkeltDarabokAzUzenetbol(
      hiba instanceof Error ? hiba.message : String(hiba),
    )
    if (elkeltek) redirect(elkeltKosarUt(elkeltek, orszag, oldalSzegmens))
    if (keves)
      return {
        ok: false,
        uzenet:
          "A rendelés nem jött létre, a kártyás zárolást visszavontuk. {title}: ebből nincs ennyi raktáron. Csökkentsd a darabszámot a kosárban (ha két sorban szerepel, töröld a fölösleget), és add le újra a rendelést.".replace(
            "{title}",
            () => keves,
          ),
        kod: "checkoutPayment.errNotEnoughStockReleased",
        parameterek: { title: keves },
      }
    if (visszarendezes === "elengedve")
      return {
        ok: false,
        uzenet:
          "A rendelés nem jött létre, a kártyás zárolást visszavontuk. A kosarad megmaradt, próbáld újra.",
        kod: "checkoutPayment.errNotPlacedReleased",
      }
    if (visszarendezes === "sikertelen")
      return {
        ok: false,
        uzenet:
          "Nem tudjuk biztosan, hogy a rendelés létrejött-e, és a kártyádon zárolás maradhat. Nyomd meg újra a Megrendel gombot: előbb ellenőrizzük. Ha valami hiányzik a kosárból, nem veszett el. Ha elakadsz, írj nekünk.",
        kod: "checkoutPayment.errNotPlacedHoldKept",
      }
    return {
      ok: false,
      uzenet: rendelesHibaUzenet(hiba),
      kod: rendelesHibaKod(hiba),
      parameterek: rendelesHibaParameterek(hiba),
    }
  }

  const cartCacheTag = await getCacheTag("carts")
  updateTag(cartCacheTag)

  const elso = valasz?.orders?.[0]

  if (elso) {
    if (valasz.pending_pickup_cart_id) {
      // A kiszallitott rendeles all, a bolti meg nem: a hatter egy ujabb
      // hivasra befejezi. A vevo a meglevo rendelesre jut.
      console.error(
        "A bolti átvételes rendelés még nem jött létre:",
        valasz.pending_pickup_cart_id,
      )
    }

    const orderCacheTag = await getCacheTag("orders")
    updateTag(orderCacheTag)

    // A visszaigazolo lap reszleteit csak ez a bongeszo lathatja (audit P1/5):
    // alairt, egy oras suti a most leadott rendelesekrol. Ha nem sikerul, a
    // rendeles ettol meg leadott, a lap a semleges oldalt mutatja. A SORREND
    // SZAMIT: a hatter valaszaban elol a kiszallitott, utana a bolti, es a lap
    // ebbol tudja meg a vegyes kosar parjat (`sutiPar`, kartya d0d177a6).
    try {
      await setRendelesMegtekintes(valasz.orders.map((rendeles) => rendeles.id))
    } catch (hiba) {
      console.error(
        "A rendelés megtekintési sütije nem állítható be:",
        hiba instanceof Error ? hiba.message : String(hiba),
      )
    }

    removeCartId()
    redirect(
      `/${segmentInLanguageOf(orszag ?? "hu", oldalSzegmens)}/order/${elso.id}/confirmed`,
    )
  }

  /*
    IDE AKKOR JUTUNK, HA A HIVAS SIKERULT, DE A KOSAR NEM LETT RENDELES.

    A regi kod ilyenkor a kosarat adta vissza, es a hivok egyike sem nezte meg:
    a komponens csak a `catch` agat figyelte, az utvonal-kezelo pedig a
    `try` utan ugyanarra a hiba-cimre iranyitott. Vagyis ez az allapot eddig is
    KUDARC volt, csak nem mondta ki senki.
  */
  return {
    ok: false,
    uzenet: rendelesUzenet(undefined),
    kod: rendelesUzenetKod(undefined),
  }
}

// a cart that is already an order; a read that fails is "not known to be one"
async function kosarLezarult(id: string): Promise<boolean> {
  return await sdk.client
    .fetch<{ cart?: { completed_at?: string | null } }>(`/store/carts/${id}`, {
      method: "GET",
      query: { fields: "id,completed_at" },
      headers: { ...(await getAuthHeaders()) },
      cache: "no-store",
    })
    .then((valasz) => !!valasz?.cart?.completed_at)
    .catch(() => false)
}

/**
 * A LEADOTT KOSAR, AMIROL A BONGESZO MEG NEM TUD (2dbd6e5f): a leadas valasza
 * elveszett, vagy a webhook adta le a kosarat, es a suti meg ra mutat. A
 * `placeOrder` egy lezart kosaron a meglevo rendelest adja vissza, beallitja a
 * megtekintesi sutit, es a visszaigazolasra visz; uj rendeles nem lesz.
 */
export async function tovabbHaMarLeadva(
  oldalSzegmens?: string,
): Promise<{ leadva: boolean; eredmeny?: PenztarEredmeny }> {
  const id = await getCartId()
  if (!id || !(await kosarLezarult(id))) return { leadva: false }
  return { leadva: true, eredmeny: await placeOrder(id, oldalSzegmens) }
}

/**
 * Updates the countrycode param and revalidates the regions cache
 * @param regionId
 * @param countryCode
 */
export async function updateRegion(countryCode: string, currentPath: string) {
  const cartId = await getCartId()
  const region = await getRegion(countryCode)

  if (!region) {
    throw new Error(`Region not found for country code: ${countryCode}`)
  }

  if (cartId) {
    await updateCart({ region_id: region.id })
    const cartCacheTag = await getCacheTag("carts")
    updateTag(cartCacheTag)
  }

  const regionCacheTag = await getCacheTag("regions")
  updateTag(regionCacheTag)

  const productsCacheTag = await getCacheTag("products")
  updateTag(productsCacheTag)

  redirect(`/${countryCode}${currentPath}`)
}

/**
 * A KOSAR SZALLITASI OSZTALYA, ES AZ A TETEL, AMI ELOIDEZTE.
 *
 * A hatteroldal donti el, a kirakat kerdez -- ugyanaz a szabaly, mint a
 * fizetesi modoknal. A vegpontot a commerce oldalan a `store/shipping-class`
 * route adja (#86), es KET mezot ad: az osztalyt, es a sort okozo TETEL
 * AZONOSITOJAT.
 *
 * A masodik nelkul a kosar csak kovetkeztetni tudna ("csak a szemelyes atvetel
 * jott vissza"), es egy kovetkeztetes nem tudja MEGNEVEZNI a tetelt. A
 * megnevezes viszont az egesz dontes indoka volt.
 *
 * NEM gyorsitotarazzuk: az osztaly a kosar TARTALMAtol fugg, es a kosar minden
 * modositassal valtozik. Egy gyorsitotarazott valasz azt allitana a vevonek,
 * hogy meg mindig bolti atvetel jar, miutan kivette az elo allatot.
 */
export type KosarSzallitasiOsztaly = {
  shipping_class: string
  shipping_class_source: string | null
  /**
   * P4-2: a kulon, bolti atveteles rendelesbe kerulo sorok. Ures, ha nincs
   * bontas (a vegpont regebbi valasza nem hozza: akkor is ures).
   */
  split_line_ids?: string[]
}

export async function retrieveCartShippingClass(): Promise<KosarSzallitasiOsztaly | null> {
  const cartId = await getCartId()
  if (!cartId) return null

  const headers = {
    ...(await getAuthHeaders()),
  }

  /**
   * A HIBAT ELNYELJUK, ES EZT KIMONDJUK: ha a vegpont nem valaszol, a kosar
   * TOBBI resze attol meg mukodjon. A sav ilyenkor NEM jelenik meg -- vagyis a
   * hiba iranya a HALKABB fele all: nem allitunk korlatozast, amirol nem
   * tudunk. A forditott (hiba eseten mutassuk a savot) azt allitana, hogy
   * bolti atvetel jar, holott epp nem tudjuk.
   */
  return await sdk.client
    .fetch<KosarSzallitasiOsztaly>("/store/shipping-class", {
      query: { cart_id: cartId },
      headers,
      cache: "no-store",
    })
    .catch(() => null)
}

export async function listCartOptions() {
  const cartId = await getCartId()
  const headers = {
    ...(await getAuthHeaders()),
  }
  const next = {
    ...(await getCacheOptions("shippingOptions")),
  }

  return await sdk.client.fetch<{
    shipping_options: HttpTypes.StoreCartShippingOption[]
  }>("/store/shipping-options", {
    query: { cart_id: cartId },
    next,
    headers,
    cache: "force-cache",
  })
}
