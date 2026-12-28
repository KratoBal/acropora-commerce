import type { Key } from "@lib/i18n/dictionary"

/**
 * AZ AJÁNDÉKKÁRTYA MEGVÉTELE A KIRAKATON (kártya fc2b3d19, S4). A vevő a `/ajandekkartya` oldalon választ: dizájn, összeg, szöveg,
 * Kitől, címzett (vagy magának), mikor menjen. A kosárba a webshop saját végpontja teszi (`/store/carts/:id/gift-card-purchase`,
 * S1), és a webshop dönt: itt csak az áll, ami a vevőnek szól és amit a böngészőben előre megmondhatunk.
 *
 * A HATÁROK A WEBSHOPÉ (S1, `gift-card-purchase.ts`): a címletek, a szöveg és a Kitől hossza itt csak az űrlap súgója és számlálója;
 * a szabad összeg határa a webshop beállítása, azt a webshop válasza mondja meg.
 *
 * A DIZÁJNOKAT AZ OS ÍRJA (S3, `GET /store/gift-card-designs`, `ajandekkartya-dizajn.ts`). Az alábbi három színes lap a próbakártya:
 * ez áll a lapon, amíg az OS nem írt dizájnt, és a színei adják az OS kép nélküli dizájnjainak lapját. Aktív dizájn nélkül a webshop
 * az azonosító alakját ellenőrzi, a listát nem.
 */

export const AJANDEKKARTYA_CIMLETEK = [5_000, 10_000, 20_000, 50_000] as const
export const AJANDEKKARTYA_SZOVEG_MAX = 200
export const AJANDEKKARTYA_KITOL_MAX = 40

export type AjandekkartyaDizajn = { id: string; nev: Key; hatter: string }

export const AJANDEKKARTYA_DIZAJNOK: readonly AjandekkartyaDizajn[] = [
  {
    id: "korall",
    nev: "giftCardPage.designCoral",
    hatter: "linear-gradient(135deg, #f28b6c 0%, #d9485f 100%)",
  },
  {
    id: "zatony",
    nev: "giftCardPage.designReef",
    hatter: "linear-gradient(135deg, #1b6f8f 0%, #0f2f4a 100%)",
  },
  {
    id: "unnepi",
    nev: "giftCardPage.designFestive",
    hatter: "linear-gradient(135deg, #2f6b4f 0%, #b8892f 100%)",
  },
]

type Sor = { metadata?: Record<string, unknown> | null } | null | undefined

/** A webshop jele a kártya-soron (S1: `acropora_line_item_kind: "gift_card"`). */
export const ajandekkartyaSor = (sor: Sor): boolean =>
  sor?.metadata?.acropora_line_item_kind === "gift_card"

/**
 * CSAK AJÁNDÉKKÁRTYA VAN A KOSÁRBAN: nincs mit szállítani, a pénztár a szállítás lépését kihagyja, és a cím a számlázási cím.
 * A webshop egy ilyen kosárba árut nem enged (S1), tehát "minden sor kártya" és "van kártya-sor" ugyanaz; az előbbit nézzük, hogy
 * egy szabályt kerülő vegyes kosár a szállítás lépését NE veszítse el.
 */
export const digitalisKosar = (
  kosar: { items?: Sor[] | null } | null | undefined,
): boolean => {
  const sorok = kosar?.items ?? []
  return sorok.length > 0 && sorok.every(ajandekkartyaSor)
}

/** A szállítás lépése kész: van szállítási mód, vagy nincs mit szállítani. */
export const szallitasKesz = (
  kosar:
    | { items?: Sor[] | null; shipping_methods?: unknown[] | null }
    | null
    | undefined,
): boolean =>
  (kosar?.shipping_methods?.length ?? 0) > 0 || digitalisKosar(kosar)

/** A budapesti eltolás (percben) egy pillanatban: +60 télen, +120 nyáron. */
const budapestiEltolas = (pillanat: number): number => {
  const reszek = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Budapest",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(pillanat))
  const ertek = (tipus: string) =>
    Number(reszek.find((r) => r.type === tipus)?.value)
  const fali = Date.UTC(
    ertek("year"),
    ertek("month") - 1,
    ertek("day"),
    ertek("hour"),
    ertek("minute"),
  )
  return Math.round((fali - Math.floor(pillanat / 60_000) * 60_000) / 60_000)
}

/**
 * A VEVŐ BUDAPESTI FALIÓRÁJA (`2026-12-24`, `08:00`) UTC ISO-ként, ahogy a webshop várja; rossz alaknál null. A bolt naptára
 * Budapesté, akárhol van a vevő gépe. Két lépés, mert az eltolás attól függ, a pillanat a téli vagy a nyári időbe esik.
 */
export const budapestiIdopontIso = (
  datum: string,
  ido: string,
): string | null => {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datum)
  const i = /^(\d{2}):(\d{2})$/.exec(ido)
  if (!d || !i) return null
  const [ev, ho, nap, ora, perc] = [
    Number(d[1]),
    Number(d[2]),
    Number(d[3]),
    Number(i[1]),
    Number(i[2]),
  ]
  if (ho < 1 || ho > 12 || nap < 1 || nap > 31 || ora > 23 || perc > 59)
    return null
  const fali = Date.UTC(ev, ho - 1, nap, ora, perc)
  const visszaalakitva = new Date(fali)
  if (
    visszaalakitva.getUTCDate() !== nap ||
    visszaalakitva.getUTCMonth() !== ho - 1
  )
    return null
  let pillanat = fali - budapestiEltolas(fali) * 60_000
  pillanat = fali - budapestiEltolas(pillanat) * 60_000
  return new Date(pillanat).toISOString()
}

/** A webshop kódja, ha kártya most nem vehető (`GIFT_CARD_SALE_OFF`); a pénztár a hibaüzenetben keresi (`penztar-uzenet.ts`). */
export const KARTYA_NEM_VEHETO_KOD = "gift_card_sale_off"

/**
 * A webshop válaszkódja a szótár kulcsa (a kártya-beváltás mintájára): a vevő a saját nyelvén kapja a mondatot. Minden kódhoz sor
 * áll (`bolt-4xx-kodok.spec.ts` méri); ismeretlen kód vagy hálózati hiba: az általános mondat, ami nem a vevő választását hibáztatja.
 */
const VASARLAS_KODOK: Record<string, Key> = {
  [KARTYA_NEM_VEHETO_KOD]: "giftCardPage.unavailable",
  gift_card_design_invalid: "giftCardPage.errorDesign",
  gift_card_amount_invalid: "giftCardPage.errorAmount",
  gift_card_message_too_long: "giftCardPage.errorMessage",
  gift_card_from_too_long: "giftCardPage.errorFrom",
  gift_card_recipient_invalid: "giftCardPage.errorRecipient",
  gift_card_send_at_invalid: "giftCardPage.errorSendAt",
  gift_card_purchase_mixed_cart: "giftCardPage.errorMixedCart",
  gift_card_purchase_no_credit: "cartPage.giftCardPurchaseNoCredit",
  cart_not_found: "cartPage.giftCardNoCart",
  cart_already_ordered: "cartPage.giftCardCartOrdered",
}

export const AJANDEKKARTYA_VASARLAS_HIBA: Key = "giftCardPage.errorGeneric"

export const ajandekkartyaVasarlasUzenet = (kod: string | undefined): Key =>
  (kod ? VASARLAS_KODOK[kod] : undefined) ?? AJANDEKKARTYA_VASARLAS_HIBA
