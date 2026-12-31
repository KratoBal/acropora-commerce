import type { Key } from "@lib/i18n/dictionary"
import { ajandekkartyavalFizetve, type KosarJovairassal } from "./ajandekkartya"

/**
 * LOYALTY POINTS THE CUSTOMER PAYS WITH (t-20261231-pontbevaltas-kirakat). The shop carries them as the gift card, a credit line on the
 * cart (`reference: "loyalty_points"`): a means of payment, the total already stands without it. Here is only what the customer sees of it.
 */
export type PontJovairas = { osszeg: number }

/** The points' share on a cart or an order, or null. On an order a part given back is its own NEGATIVE row: the sum is what the points paid. */
export function pontJovairas(
  kosar: KosarJovairassal | null | undefined,
): PontJovairas | null {
  const osszeg = (kosar?.credit_lines ?? [])
    .filter((s) => s?.reference === "loyalty_points")
    .reduce((o, s) => o + Number(s?.amount ?? 0), 0)
  return osszeg > 0 ? { osszeg } : null
}

/** The points pay for everything. Rounded to whole forints, as the gift card's rule. */
export const ponttalFizetve = (
  kosar: KosarJovairassal | null | undefined,
): boolean => !!pontJovairas(kosar) && Math.round(kosar?.total ?? 0) === 0

/** Nothing is left to pay, because a gift card or the points cover it: no payment step, no payment session. */
export const jovairassalFizetve = (
  kosar: KosarJovairassal | null | undefined,
): boolean => ajandekkartyavalFizetve(kosar) || ponttalFizetve(kosar)

/** The name of what paid for everything, or null when something was left to pay. */
export const jovairasNeve = (
  kosar: KosarJovairassal | null | undefined,
): Key | null =>
  ajandekkartyavalFizetve(kosar)
    ? "checkoutPayment.giftCard"
    : ponttalFizetve(kosar)
      ? "guestOrder.pointsLine"
      : null

/** What the shop says about the points and this cart (`GET /store/carts/:id/loyalty-points`). */
export type PontAllapot = {
  balance: number
  max_points: number
  min_points: number
  min_order: number
  point_value: number
  missing_to_min_order: number
  blocked:
    | "gift_card_purchase"
    | "min_points"
    | "mixed_cart"
    | "gift_card"
    | "min_order"
    | null
}

/** What the checkout shows of the points. `rejtve`: no row at all. */
export type PontNezet =
  | { fajta: "rejtve" }
  | { fajta: "hiba" }
  | { fajta: "bevaltva"; osszeg: number; mindent: boolean; vegyes: boolean }
  | { fajta: "bevalthato"; pont: number; osszeg: number; mindent: boolean }
  | {
      fajta: "akadaly"
      ok: "min_points" | "mixed_cart" | "gift_card" | "min_order"
    }

/**
 * WHICH OF PICASSO'S STATES STANDS. Points already on the cart come first, from the cart itself: they can be taken off even when the shop's
 * answer is missing or the redemption was switched off meanwhile. `null` is "switched off, or a guest": no row; "hiba" is "could not be asked".
 */
export function pontNezet(
  kosar: KosarJovairassal | null | undefined,
  allapot: PontAllapot | "hiba" | null,
): PontNezet {
  const rajta = pontJovairas(kosar)
  if (rajta) {
    // the shop takes the points off a cart that became two orders; until it has, nothing is said to be covered
    const vegyes =
      allapot !== null && allapot !== "hiba" && allapot.blocked === "mixed_cart"
    return {
      fajta: "bevaltva",
      osszeg: rajta.osszeg,
      mindent: !vegyes && ponttalFizetve(kosar),
      vegyes,
    }
  }
  if (allapot === null) return { fajta: "rejtve" }
  if (allapot === "hiba") return { fajta: "hiba" }
  // no points, or a cart that buys a gift card (card only): the points have nothing to say here
  if (allapot.balance < 1 || allapot.blocked === "gift_card_purchase")
    return { fajta: "rejtve" }
  if (allapot.blocked) return { fajta: "akadaly", ok: allapot.blocked }
  if (allapot.max_points < 1) return { fajta: "rejtve" }
  const osszeg = allapot.max_points * allapot.point_value
  return {
    fajta: "bevalthato",
    pont: allapot.max_points,
    osszeg,
    mindent: osszeg >= Math.round(kosar?.total ?? 0),
  }
}

/** The number typed for fewer points, or null when it is not a whole number between the limits. Spaces between the digits are allowed. */
export function pontSzam(
  szoveg: string,
  min: number,
  max: number,
): number | null {
  const tiszta = szoveg.replace(/[\s\u00a0]/g, "")
  if (!/^\d{1,9}$/.test(tiszta)) return null
  const n = Number(tiszta)
  return n >= min && n <= max ? n : null
}

/** A count of points, grouped as the prices are (`5 000`): the Hungarian locale alone would leave a four-digit number ungrouped. */
export const szamKiiras = (n: number): string =>
  new Intl.NumberFormat("hu-HU", {
    useGrouping: "always",
  } as unknown as Intl.NumberFormatOptions).format(n)
