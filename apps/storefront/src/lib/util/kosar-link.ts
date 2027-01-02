import type { Key } from "@lib/i18n/dictionary"

/**
 * A TELEFONOS RENDELÉS LINKJE (`/kosar-link`, commerce #1412): a kolléga rakta össze a kosarat, a vevő ezen a lapon nézi meg,
 * adja meg az irányítószámát vagy a telefonszámát, és a pénztárban ő adja le a rendelést.
 */
export type KosarLinkTetel = {
  product_title: string | null
  variant_title: string | null
  thumbnail: string | null
  quantity: number
  unit_price: number
  total: number
}

export type KosarLinkNezet = {
  items: KosarLinkTetel[]
  item_total: number
  expires_at: string
  /** Mivel nyitható: ami a kosár szállítási címén ott van. */
  answers: ("postal_code" | "phone")[]
}

export type KosarLinkHiba = { ok: false; kulcs: Key }

/** A háttér `staff_link_*` kódjai a szótár kulcsaira; ismeretlen kód, 5xx, hálózati hiba: „most nem sikerült”. */
const KODOK: Record<string, Key> = {
  staff_link_not_found: "phoneCart.notFound",
  staff_link_completed: "phoneCart.completed",
  staff_link_superseded: "phoneCart.superseded",
  staff_link_expired: "phoneCart.expired",
  staff_link_locked: "phoneCart.locked",
  staff_link_contact_mismatch: "phoneCart.mismatch",
}

/** A próbálkozás-korlát 429-e kód nélkül jön, ezért az állapot dönt. */
export const kosarLinkHiba = (
  allapot: number | undefined,
  kod?: string,
): Key => {
  if (allapot === 429) return "phoneCart.tooMany"
  if (allapot === 404) return "phoneCart.notFound"
  return (kod && KODOK[kod]) || "phoneCart.failed"
}

/** A mező felirata arról, amit ezen a kosáron meg lehet adni. */
export const kosarLinkMezoKulcs = (answers: KosarLinkNezet["answers"]): Key => {
  if (answers.length !== 1) return "phoneCart.answerLabel"
  return answers[0] === "phone"
    ? "phoneCart.answerLabelPhone"
    : "phoneCart.answerLabelPostcode"
}

/** Ezek után a lapon nincs mit tenni: a tételek és az űrlap helyén csak a mondat áll. */
export const KOSAR_LINK_LEZART: ReadonlySet<Key> = new Set<Key>([
  "phoneCart.notFound",
  "phoneCart.completed",
  "phoneCart.superseded",
  "phoneCart.expired",
  "phoneCart.locked",
])

/** Egy mező, kétféle válasz: négy számjegy irányítószám, minden más telefonszám. */
export const kosarLinkValasz = (
  beirt: string,
): { postal_code: string } | { phone: string } => {
  const ertek = beirt.trim()
  return /^\d{4}$/.test(ertek) ? { postal_code: ertek } : { phone: ertek }
}
