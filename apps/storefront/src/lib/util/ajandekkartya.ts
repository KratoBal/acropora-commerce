import type { Key } from "@lib/i18n/dictionary"

/**
 * AZ AJÁNDÉKKÁRTYA A KOSÁRBAN (kártya 495c0007). A webshop kosár-jóváírásként viszi (`credit_lines`, `reference:
 * "gift_card"`): fizetőeszköz, nem kedvezmény, a végösszeg már nélküle számol. Itt csak az áll, amit a vevő lát belőle:
 * mennyit fizet, a kártya kódjának utolsó négy jele, és hogy maradt-e fizetendő.
 *
 * SAJÁT MODUL, a kedvezmény-üzenet okán: a `lib/data/cart.ts` `"use server"`, jsdom alatt be sem importálható.
 */

type JovairasSor = {
  amount?: number | string | null
  reference?: string | null
  metadata?: Record<string, unknown> | null
}

export type KosarJovairassal = {
  total?: number | null
  credit_lines?: (JovairasSor | null)[] | null
}

export type AjandekkartyaJovairas = { osszeg: number; utolso4: string | null }

/**
 * A kosáron álló ajándékkártya-jóváírás, vagy null. Egy kosáron egy kártya áll (a webshop cseréli). Rendelésen a kártyára
 * visszaírt többlet külön, NEGATÍV sor (kártya d305e78a): a sorok összege az, amit a kártya ténylegesen fizetett.
 */
export function ajandekkartyaJovairas(
  kosar: KosarJovairassal | null | undefined,
): AjandekkartyaJovairas | null {
  const sorok = (kosar?.credit_lines ?? []).filter(
    (s): s is JovairasSor => s?.reference === "gift_card",
  )
  if (!sorok.length) return null
  const osszeg = sorok.reduce((o, s) => o + Number(s.amount ?? 0), 0)
  // amit teljesen visszaírtunk, azt a kártya nem fizette
  if (sorok.some((s) => Number(s.amount ?? 0) < 0) && !(osszeg > 0)) return null
  const utolso4 = sorok.find((s) => s.metadata?.code_last4)?.metadata
    ?.code_last4
  return {
    osszeg,
    utolso4: typeof utolso4 === "string" ? utolso4 : null,
  }
}

/** A kártya mindent fizet: nincs fizetési lépés (a starter `paidByGiftcard` ága). */
export function ajandekkartyavalFizetve(
  kosar: KosarJovairassal | null | undefined,
): boolean {
  // egesz forintra: az osszegzett vegosszeg egy hajszallal elterhet a nullatol (teszt bolt, #332: -6.1e-21)
  return !!ajandekkartyaJovairas(kosar) && Math.round(kosar?.total ?? 0) === 0
}

export const KARTYA_NEM_HASZNALHATO: Key = "cartPage.giftCardInvalid"

export const KARTYA_MOST_NEM_ELLENORIZHETO: Key = "cartPage.giftCardUnavailable"

/**
 * A webshop 4xx válaszának KÓDJA a szótár kulcsa (t-20261203-backend-4xx-kod): a vevő a saját nyelvén kapja a mondatot, nem a
 * webshop magyar `message`-ét. Minden kódhoz sor áll (a webshop minden 4xx válasza ad kódot); egy ismeretlen kód, vagy a
 * kód nélküli válasz a régi két mondatra esik vissza.
 */
const KARTYA_KODOK: Record<string, Key> = {
  gift_card_unusable: KARTYA_NEM_HASZNALHATO,
  gift_card_mixed_cart: "cartPage.giftCardMixedCart",
  gift_card_with_loyalty: "cartPage.giftCardWithLoyalty",
  gift_card_nothing_to_pay: "cartPage.giftCardNothingToPay",
  // fc2b3d19: a gift card is bought by card only, so no gift card pays for one
  gift_card_purchase_no_credit: "cartPage.giftCardPurchaseNoCredit",
  cart_not_found: "cartPage.giftCardNoCart",
  cart_already_ordered: "cartPage.giftCardCartOrdered",
}

/**
 * A vevőnek szánt mondat a webshop válaszából. A kód dönt, ha ismerjük. Kód nélkül: 400 a kód nem használható (egy mondat minden
 * okra, a webshop is így felel); minden más (5xx, hálózat, ismeretlen kód): NEM a kód a baj, tehát nem mondjuk azt, hogy rossz.
 */
export function ajandekkartyaUzenet(
  allapot: number | undefined,
  kod?: string,
): { kod: Key; szerverUzenet?: string } {
  const ismert = kod ? KARTYA_KODOK[kod] : undefined
  if (ismert) return { kod: ismert }
  if (allapot === 400) return { kod: KARTYA_NEM_HASZNALHATO }
  return { kod: KARTYA_MOST_NEM_ELLENORIZHETO }
}
