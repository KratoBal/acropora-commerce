import "server-only"
import { cookies as nextCookies } from "next/headers"

import {
  MEGTEKINTES_ELETTARTAM_MP,
  MEGTEKINTES_SUTI,
  alairtMegtekintesSuti,
  bovitettMegtekintesSuti,
} from "@lib/util/rendeles-megtekintes"
import {
  cacheAzonositoSutiBeallitas,
  CACHE_AZONOSITO_SUTI,
} from "@lib/util/cache-azonosito"

export const getAuthHeaders = async (): Promise<
  { authorization: string } | Record<string, never>
> => {
  try {
    const cookies = await nextCookies()
    const token = cookies.get("_medusa_jwt")?.value

    if (!token) {
      return {}
    }

    return { authorization: `Bearer ${token}` }
  } catch {
    return {}
  }
}

export const getCacheTag = async (tag: string): Promise<string> => {
  try {
    const cookies = await nextCookies()
    const cacheId = cookies.get("_medusa_cache_id")?.value

    if (!cacheId) {
      return ""
    }

    return `${tag}-${cacheId}`
  } catch {
    return ""
  }
}

/**
 * A LEKERES CIMKEI: a latogatonkenti ES a kozos (kartya 2d22116c).
 *
 * Eddig CSAK a latogatonkenti cimke allt (`products-<_medusa_cache_id>`),
 * suti nelkul pedig SEMMI, mikozben a termek-lekeres `force-cache`. Egy
 * arvaltozasra tehat semmi nem tudta egyszerre minden latogato gyorsitotarat
 * uriteni: a kozponti `revalidateTag` a latogatonkenti cimket nem eri el, a
 * cimke nelkuli bejegyzest pedig semmi. A KOZOS cimke (`products`) ezt adja
 * meg: az `/api/revalidate` egy hivassal mindet uriti. A latogatonkenti marad,
 * mert a kosar es a fiok a sajat urites-hivasaiban arra epit.
 */
export const getCacheOptions = async (
  tag: string,
): Promise<{ tags: string[] }> => {
  if (typeof window !== "undefined") {
    return { tags: [tag] }
  }

  const cacheTag = await getCacheTag(tag)

  return { tags: cacheTag ? [cacheTag, tag] : [tag] }
}

/**
 * A PUBLIKUS KATALOGUS CIMKEI, SUTI NELKUL (FE-7, Balazs 2026-10-07: a
 * publikus lapok gyorsitotarazhatok legyenek).
 *
 * A `getCacheOptions` a latogatonkenti `_medusa_cache_id` sutit olvassa, es a
 * Next.js-ben egy suti olvasasa az EGESZ utvonalat dinamikussa teszi: minden
 * termek-, kategoria- es marka-lap `private, no-store` valaszt adott, mert a
 * lekeresuk sutit olvasott. A katalogus adata nem latogatofuggo (vasarlo-fuggo
 * ar, vevocsoport nincs a boltban), tehat a publikus lekeres CSAK a kozos
 * cimket viszi; az arvaltozasra az `/api/revalidate` ezt uriti (#514).
 * A kosar, a fiok es a penztar tovabbra is a `getCacheOptions`-t hasznalja.
 */
export const getPublicCacheOptions = async (
  tag: string,
): Promise<{ tags: string[] }> => ({ tags: [tag] })

// `sameSite: "lax"` rather than `"strict"`: the customer returns from a
// redirect-based payment method (iDEAL, Bancontact, ...) via a cross-site
// top-level navigation. A "strict" cookie is withheld on that navigation, so
// the storefront would see a logged-out, cartless visitor and render a 404 for
// the checkout page instead of resuming the order. "lax" is sent on top-level
// GET navigations while still blocking cross-site subrequests.
/**
 * FE-7 3. resz: a cache-sutit a middleware mar nem adja minden latogatonak,
 * csak annak, akinek kosara vagy belepese van. Az uj kosar es az uj belepes
 * itt kapja meg, hogy a sajat cimkei (`getCacheTag`) mar az elso muveletnel
 * uritsenek (`lib/util/cache-azonosito.ts`).
 */
const biztositsCacheAzonositot = (
  cookies: Awaited<ReturnType<typeof nextCookies>>,
) => {
  if (cookies.get(CACHE_AZONOSITO_SUTI)?.value) return
  cookies.set(
    CACHE_AZONOSITO_SUTI,
    crypto.randomUUID(),
    cacheAzonositoSutiBeallitas(),
  )
}

/** Whose sign-in a token is. Read, not checked: it decides only about this browser's own cookies. */
const kieABelepes = (token: string | undefined): string | null => {
  try {
    const { actor_id } = JSON.parse(
      Buffer.from(token!.split(".")[1], "base64url").toString("utf8"),
    )
    return typeof actor_id === "string" && actor_id ? actor_id : null
  } catch {
    return null
  }
}

/**
 * Keeps the sign-in. ANOTHER customer's over one that was never signed out (it ended by itself, see `retrieveCustomer`) starts with a cart
 * of its own, as after a sign-out.
 */
export const setAuthToken = async (token: string) => {
  const cookies = await nextCookies()
  biztositsCacheAzonositot(cookies)
  const elozo = kieABelepes(cookies.get("_medusa_jwt")?.value)
  if (elozo && elozo !== kieABelepes(token)) await removeCartId()
  cookies.set("_medusa_jwt", token, {
    maxAge: 60 * 60 * 24 * 7,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  })
}

export const removeAuthToken = async () => {
  const cookies = await nextCookies()
  cookies.set("_medusa_jwt", "", {
    maxAge: -1,
  })
}

export type PendingCustomer = {
  email: string
  first_name?: string
  last_name?: string
  phone?: string
  /** A pipa be volt jelolve: az elfogadas rekordjat a szerver irja (audit A4, vevo-iker). */
  aszf?: boolean
  /** The language of the registration page, when it is not Hungarian: the account's mails are written in it. */
  nyelv?: "en"
  /**
   * LEGACY: a szerver atvetele elott irt suti ide tette a kliens-rekordot. Mar
   * nem kuldjuk el sehova; csak annyit jelent, hogy a pipa be volt jelolve.
   */
  metadata?: Record<string, unknown>
}

// The customer record is created at the first login, not by the registration
// itself. The extra signup fields wait in a cookie until then, so an
// interrupted sign-up is finished by the next login.
export const setPendingCustomer = async (customer: PendingCustomer) => {
  const cookies = await nextCookies()
  cookies.set("_medusa_pending_customer", JSON.stringify(customer), {
    maxAge: 60 * 60 * 24,
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
  })
}

export const getPendingCustomer = async (): Promise<PendingCustomer | null> => {
  const cookies = await nextCookies()
  const value = cookies.get("_medusa_pending_customer")?.value

  if (!value) {
    return null
  }

  try {
    return JSON.parse(value) as PendingCustomer
  } catch {
    return null
  }
}

export const removePendingCustomer = async () => {
  const cookies = await nextCookies()
  cookies.set("_medusa_pending_customer", "", {
    maxAge: -1,
  })
}

export const getCartId = async () => {
  const cookies = await nextCookies()
  return cookies.get("_medusa_cart_id")?.value
}

// See the note on `setAuthToken`: `sameSite: "lax"` so the cart cookie survives
// the cross-site return navigation from a redirect-based payment method.
export const setCartId = async (cartId: string) => {
  const cookies = await nextCookies()
  biztositsCacheAzonositot(cookies)
  cookies.set("_medusa_cart_id", cartId, {
    maxAge: 60 * 60 * 24 * 7,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  })
}

export const removeCartId = async () => {
  const cookies = await nextCookies()
  cookies.set("_medusa_cart_id", "", {
    maxAge: -1,
  })
}

/**
 * WHAT HAPPENED TO A REFUSED PLACEMENT, KEPT OUTSIDE THE BUTTON. After the card
 * hold is released the lines come back under new ids, so the checkout asks for
 * the shipping method again and draws another step: the button that held the
 * sentence is gone. A short-lived cookie, bound to the cart, carries it to
 * whichever step is drawn.
 */
const PENZTAR_UZENET_SUTI = "_acropora_penztar_uzenet"
export type PenztarUzenetFajta =
  | "elengedve"
  | "elengedveKeves"
  | "sikertelen"
  | "leadva"
  | "visszakerult"
  | "masikKosar"
  | "masikKosarLevelNelkul"
  | "masholNemSikerult"
  | "masholElengedve"
  | "masholEllenorzes"
  | "arValtozott"

/** In the place of the cart's id, for a browser that holds no cart. */
export const NINCS_KOSAR = "nincs"

export const setPenztarUzenet = async (
  kosarId: string,
  fajta: PenztarUzenetFajta,
  /** the product named by the sentence (`elengedveKeves`); encoded, so it cannot hold the separator */
  nev?: string,
) => {
  const cookies = await nextCookies()
  const ertek = `${kosarId}:${fajta}${nev ? `:${encodeURIComponent(nev)}` : ""}`
  cookies.set(PENZTAR_UZENET_SUTI, ertek, {
    maxAge: 60 * 10,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  })
}

export const getPenztarUzenet = async (
  kosarId: string,
): Promise<PenztarUzenetFajta | null> => {
  const cookies = await nextCookies()
  const [kosar, fajta] = (cookies.get(PENZTAR_UZENET_SUTI)?.value ?? "").split(
    ":",
  )
  return kosar === kosarId &&
    (fajta === "elengedve" ||
      fajta === "elengedveKeves" ||
      fajta === "sikertelen" ||
      fajta === "leadva" ||
      fajta === "visszakerult" ||
      fajta === "masikKosar" ||
      fajta === "masikKosarLevelNelkul" ||
      fajta === "masholNemSikerult" ||
      fajta === "masholElengedve" ||
      fajta === "masholEllenorzes" ||
      fajta === "arValtozott")
    ? fajta
    : null
}

/** The product name a message of this cart carries, or null: an unreadable value names nothing. */
export const getPenztarUzenetNev = async (
  kosarId: string,
): Promise<string | null> => {
  const cookies = await nextCookies()
  const [kosar, , nev] = (cookies.get(PENZTAR_UZENET_SUTI)?.value ?? "").split(
    ":",
  )
  if (kosar !== kosarId || !nev) return null
  try {
    return decodeURIComponent(nev)
  } catch {
    return null
  }
}

// only when there is one: writing a cookie in an action redraws the page
export const removePenztarUzenet = async () => {
  const cookies = await nextCookies()
  if (!cookies.get(PENZTAR_UZENET_SUTI)) return
  cookies.set(PENZTAR_UZENET_SUTI, "", { maxAge: -1 })
}

/**
 * A most leadott rendelesek megtekintesi sutije (rendeles-megtekintes.ts):
 * alairt, egy oras, csak a szerver olvassa. Titok nelkul nem ad sutit.
 */
export const setRendelesMegtekintes = async (
  rendelesIdk: readonly string[],
) => {
  const ertek = alairtMegtekintesSuti(rendelesIdk)
  if (!ertek) return
  const cookies = await nextCookies()
  cookies.set(MEGTEKINTES_SUTI, ertek, {
    maxAge: MEGTEKINTES_ELETTARTAM_MP,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  })
}

/**
 * A suti egy ujabb rendelessel bovitve (a kesobb letrejott bolti resz,
 * `bolti-resz.ts`), a regi lejarattal. Csak szerver-muveletbol hivhato.
 */
export const bovitsdRendelesMegtekintest = async (
  meglevoId: string,
  ujId: string,
): Promise<boolean> => {
  const cookies = await nextCookies()
  const uj = bovitettMegtekintesSuti(
    cookies.get(MEGTEKINTES_SUTI)?.value,
    meglevoId,
    ujId,
  )
  if (!uj) return false
  cookies.set(MEGTEKINTES_SUTI, uj.ertek, {
    maxAge: uj.maxAge,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  })
  return true
}

export const getRendelesMegtekintes = async (): Promise<string | undefined> => {
  const cookies = await nextCookies()
  return cookies.get(MEGTEKINTES_SUTI)?.value
}
