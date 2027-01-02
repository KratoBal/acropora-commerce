import type { Key } from "@lib/i18n/dictionary"

/**
 * A „RENDELÉS FIZETÉSE” OLDAL (a lejaro zarolas terve, 2.2): a fizetesi
 * linkrol nyilik, bejelentkezes nelkul. A hatter valasza
 * (`GET /store/order-payment/:token`) ezt az alakot adja.
 */
export type LinkAllapot = "open" | "paid" | "expired" | "superseded"

export type LinkRendeles = {
  display_id: number | string
  items: {
    title: string
    quantity: number
    total: number
    original_total?: number
  }[]
  shipping: { name: string; amount: number; original_amount?: number }[]
  total: number
  discount?: number
  gift_card?: number
  points_credit?: number
  /** money given back on an order that stands: the total is already without it */
  refunded?: number
}

export type LinkOsszegzes = {
  state: LinkAllapot
  amount: number
  currency_code: string
  /** Csak a nyitott linknél: ennyit bankkártyával nem lehet fizetni. */
  card_below_minimum?: boolean
  expires_at: string
  paid_at: string | null
  orders: LinkRendeles[]
}

/** Amit a nem fizetheto link mond: a vevo teendojevel. */
export const LINK_ALLAPOT_SZOVEG: Record<
  Exclude<LinkAllapot, "open">,
  { cim: Key; szoveg: Key }
> = {
  paid: {
    cim: "guestOrder.payLink.paidTitle",
    szoveg: "guestOrder.payLink.paidText",
  },
  expired: {
    cim: "guestOrder.payLink.expiredTitle",
    szoveg: "guestOrder.payLink.expiredText",
  },
  superseded: {
    cim: "guestOrder.payLink.supersededTitle",
    szoveg: "guestOrder.payLink.supersededText",
  },
}

/** A link-összegzés jelzője a próbálkozás-korlátra (B56): a „use server” modul csak aszinkron függvényt exportálhat, ezért itt él. */
export const LINK_TUL_SOK = "tul-sok-probalkozas" as const

export const LINK_FIZETES_MOST_NEM_SIKERULT: Key = "guestOrder.payLink.failed"

/** A hiba a vevonek: a szotar kulcsa (a hivo forditja, a vevo nyelven, az OS feluliirasaval: kartya 7bfca4eb). */
export type LinkHiba = { kod: Key; szerverUzenet?: string }

/**
 * A webshop 4xx valaszanak KODJA a szotar kulcsa (t-20261203-backend-4xx-kod): a hatter magyar mondata nem jut a vevo ele, mert az
 * angol boltban magyar mondat allna. Ismeretlen kod, 5xx, halozati hiba: a sajat „most nem sikerult” kulcsunk. A szerver-muveletbol
 * ERTEKKEL terunk vissza, nem dobunk (#371).
 */
const LINK_KODOK: Record<string, Key> = {
  payment_link_paid: "guestOrder.payLink.refusal.paid",
  payment_link_expired: "guestOrder.payLink.refusal.expired",
  payment_link_superseded: "guestOrder.payLink.refusal.superseded",
  payment_in_progress: "guestOrder.payLink.refusal.inProgress",
  payment_not_confirmed: "guestOrder.payLink.refusal.notConfirmed",
  payment_link_not_found: "guestOrder.payLink.refusal.notFound",
  payment_below_card_minimum: "guestOrder.payLink.belowMinimum",
}

/** A próbálkozás-korlát (B56): a háttér 429-e kód nélkül jön (`{ type: "too_many_requests" }`), ezért az ÁLLAPOT dönt, nem a kód. */
export const LINK_TUL_SOK_PROBALKOZAS: Key =
  "guestOrder.payLink.refusal.tooMany"

export const linkHibaUzenet = (
  allapot: number | undefined,
  kod?: string,
): LinkHiba => ({
  kod:
    allapot === 429
      ? LINK_TUL_SOK_PROBALKOZAS
      : allapot !== undefined && allapot >= 400 && allapot < 500 && kod
        ? (LINK_KODOK[kod] ?? LINK_FIZETES_MOST_NEM_SIKERULT)
        : LINK_FIZETES_MOST_NEM_SIKERULT,
})

/** A 3-D Secure utan ide ter vissza a Stripe; a lap ebbol tudja, hogy be kell fejeznie. */
export const linkVisszateresiCim = (
  origin: string,
  countryCode: string,
  token: string,
) => `${origin}/${countryCode}/rendeles-fizetese/${token}`

/** A Stripe visszateresi parameterei: sikeres-e a banki hitelesites. */
export const stripeVisszateresSikeres = (
  parameterek: URLSearchParams,
): boolean | null => {
  const allapot = parameterek.get("redirect_status")
  if (!parameterek.get("payment_intent") || !allapot) return null
  return allapot === "succeeded"
}
