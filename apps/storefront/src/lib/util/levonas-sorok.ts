import type { Translate } from "@lib/i18n/dictionary"

/**
 * WHAT STANDS BETWEEN AN ORDER'S LINES AND ITS TOTAL on the guest order page and on the payment page: a coupon, a gift card,
 * points. The shop sends each only when there is one; without these rows the lines did not add up to the total.
 */
export type Levonasok = {
  discount?: number
  gift_card?: number
  points_credit?: number
  refunded?: number
}

/** With a discount the line stands at its price before it, so that the discount's own row does not take it off twice. */
export const sorAr = (
  discount: number | undefined,
  utana: number,
  elotte: number | undefined,
): number => (discount ? (elotte ?? utana) : utana)

export const levonasSorok = (
  o: Levonasok,
  t: Translate,
): { cimke: string; osszeg: number }[] =>
  [
    { cimke: t("cartPage.discount"), osszeg: o.discount },
    { cimke: t("cartPage.giftCard"), osszeg: o.gift_card },
    { cimke: t("guestOrder.pointsLine"), osszeg: o.points_credit },
    { cimke: t("guestOrder.refundedLine"), osszeg: o.refunded },
  ].flatMap((sor) =>
    sor.osszeg ? [{ cimke: sor.cimke, osszeg: -sor.osszeg }] : [],
  )
