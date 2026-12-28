/**
 * WHERE A BUYER GOES BACK AFTER SIGNING IN (card 125456f5, item 4): a sign-in started from the cart returns to the cart, not
 * to the order list. The address carries a KEY from this closed list, never a path, so nothing outside the shop can be named.
 */
const CELOK = { kosar: "/cart" } as const

export type VisszaKulcs = keyof typeof CELOK

export const visszaKulcsE = (kulcs: unknown): kulcs is VisszaKulcs =>
  typeof kulcs === "string" &&
  Object.prototype.hasOwnProperty.call(CELOK, kulcs)

/** The path under the language segment, or null when the key is not one of ours. */
export const visszaUt = (kulcs: unknown): string | null =>
  visszaKulcsE(kulcs) ? CELOK[kulcs] : null

/** The cookie that keeps the key while the buyer is at Google (the Google callback's address is fixed). */
export const VISSZA_SUTI = "_belepes_vissza"
