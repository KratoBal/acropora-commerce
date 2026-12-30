import type { HttpTypes } from "@medusajs/types"

import { listCartShippingMethods } from "@lib/data/fulfillment"

/**
 * IS THE CHOSEN DELIVERY METHOD A PICKUP IN THE SHOP? Read from the chosen option's fulfillment set type (`pickup`), the same signal the delivery step uses, not guessed from its name.
 * In a mixed cart this is the choice for the non-live half; `false` while nothing is chosen.
 */
export function boltiOpcioValasztva(
  opciok: readonly { id: string }[] | null | undefined,
  valasztott: string | null | undefined,
): boolean {
  return (
    (
      opciok?.find((opcio) => opcio.id === valasztott) as
        { service_zone?: { fulfillment_set?: { type?: string } } } | undefined
    )?.service_zone?.fulfillment_set?.type === "pickup"
  )
}

/** The same for a cart whose options are not loaded yet; nothing is asked while nothing is chosen. */
export async function boltiAtvetelAKosaron(
  cart: Pick<HttpTypes.StoreCart, "id" | "shipping_methods">,
): Promise<boolean> {
  const valasztott = cart.shipping_methods?.at(-1)?.shipping_option_id
  if (!valasztott) return false
  return boltiOpcioValasztva(await listCartShippingMethods(cart.id), valasztott)
}
