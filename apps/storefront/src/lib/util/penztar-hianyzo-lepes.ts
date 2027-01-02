import type { HttpTypes } from "@medusajs/types"

import { szallitasKesz } from "./ajandekkartya-vasarlas"
import { jovairassalFizetve } from "./husegpont"

export type HianyzoLepes = "address" | "delivery" | "payment"

/**
 * WHICH CHECKOUT STEP STILL OWES SOMETHING, before the order can be placed; null: none.
 *
 * Measured on the test shop (2027-01-02): a cart put together by a colleague (`/kosar-link`) has a delivery address and no billing one.
 * The cart's button skipped the address step because of the delivery address, and the order button stood grey at the end without a word.
 * The billing address is the customer's to confirm, so such a cart goes through the address step. (A fresh cart looks the same: Medusa
 * gives it a delivery address with nothing but the country. The address step is the right place for that one too.)
 */
export const hianyzoLepes = (
  cart: HttpTypes.StoreCart,
): HianyzoLepes | null => {
  if (!cart.shipping_address || !cart.billing_address || !cart.email)
    return "address"
  if (!szallitasKesz(cart)) return "delivery"
  if (!cart.payment_collection && !jovairassalFizetve(cart)) return "payment"
  return null
}

/** The page opened at a later step (or none) by a cart with a delivery address and no billing one: only the address step asks for it. */
export const cimLepesreVisz = (
  lepes: string | undefined,
  cart: HttpTypes.StoreCart,
): boolean =>
  lepes !== "address" && !!cart.shipping_address && !cart.billing_address
