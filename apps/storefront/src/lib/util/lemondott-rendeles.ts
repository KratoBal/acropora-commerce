import type { Visszajaro } from "./visszajaro"

/**
 * WHAT A CALLED-OFF ORDER'S PAGE MAY SAY (card 73146abe), beside the parts that go back (`visszajaro.ts`). "Called off" is an
 * order cancelled in Medusa, whatever its business status says, or one closed as unsuccessful.
 */
export const lemondott = (
  canceled: boolean | undefined,
  uzleti: string | null | undefined,
): boolean => !!canceled || uzleti === "closed_unsuccessfully"

/** Money that came in and is (partly) still here, by Medusa's word: a hold never charged and an unpaid order are not among them. */
const BEJOTT = new Set(["captured", "partially_captured", "partially_refunded"])

/**
 * MAY THE PAGE PROMISE THE MONEY BACK ("visszatérítjük, 14 napon belül")? Only where some is still to go back. The parts say it
 * when the shop sent them; a released hold is no money, and points come back by their own line. Without parts (paid by bank
 * card only, or a ledger the shop could not read) the payment status says it, and a gift card is money whatever that says.
 */
export const visszateritestIgerhet = (rendeles: {
  refunds?: readonly Visszajaro[] | null
  fizetesiAllapot: string | null | undefined
  ajandekkartya?: number
}): boolean =>
  rendeles.refunds?.length
    ? rendeles.refunds.some(
        (r) => !r.done && r.kind !== "card_hold" && r.kind !== "points",
      )
    : BEJOTT.has(rendeles.fizetesiAllapot ?? "") ||
      (rendeles.ajandekkartya ?? 0) > 0

/**
 * THE TOTAL OF A CANCELLED ORDER, FROM ITS OWN ROWS: Medusa brings a cancelled order's total to zero (a credit line), so the page
 * wrote "Végösszeg 0 Ft" under rows of 17 999 Ft. Any other order keeps the shop's total, and so does one with an unknown row.
 */
export const vegosszeg = (rendeles: {
  canceled: boolean | undefined
  total: number | null | undefined
  /** the lines and the shipping after the coupon */
  osszegek: readonly (number | null | undefined)[]
  ajandekkartya?: number
  pontok?: number
}): number => {
  const { canceled, total, osszegek, ajandekkartya = 0, pontok = 0 } = rendeles
  if (
    !canceled ||
    !osszegek.length ||
    !osszegek.every((x) => typeof x === "number")
  )
    return total ?? 0
  const sorok = osszegek.reduce<number>((o, x) => o + Number(x), 0)
  return Math.max(0, sorok - ajandekkartya - pontok)
}
