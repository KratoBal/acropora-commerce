/**
 * THE SMALLEST AMOUNT A CARD CAN PAY (acrobot, card 653aa9cd). Stripe refuses a charge under its forint minimum, and its
 * card field does not load for one: after a gift card left 100 Ft, the buyer could choose the card, got no field, and the
 * order button failed without a reason (measured on the test shop, 2026-12-31). The number lives here only; the storefront
 * reads it from `/store/payment-options`.
 */
export const CARD_MINIMUM_HUF = 175

export const CARD_MINIMUM_MESSAGE = `Bankkártyával ${CARD_MINIMUM_HUF} Ft alatt nem lehet fizetni. Válassz másik fizetési vagy szállítási módot, vagy tegyél még valamit a kosárba.`

/** Whole forints: a summed total can sit a hair away from the round number. Only forints have this minimum here. */
export const isBelowCardMinimum = (amount: number, currencyCode: string = "huf"): boolean =>
  currencyCode.toLowerCase() === "huf" && Math.round(amount) < CARD_MINIMUM_HUF
