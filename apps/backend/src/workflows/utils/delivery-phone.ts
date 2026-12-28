import { buildShippingOptionRoleMap } from "./shipping-option-roles"
import { STRIPE_PROVIDER_ID } from "./stripe-config"

/**
 * NO PARCEL WITHOUT A PHONE NUMBER (card 125456f5, the buyer walk of 2026-12-28): the address step left the phone optional, and the OS cannot create a Foxpost, GLS or MPL
 * parcel without one ("A címzettből hiányzik: telefonszám"). A cart whose shipping method goes to a carrier (home, pickup point, heavy goods, the shipped half of a mixed
 * cart) needs a phone; a store pickup and a gift-card-only cart (no shipping method) do not.
 *
 * THE MEASURE. The OS reads the delivery address's phone, else the billing address's, and asks only that it is not empty (`webshop-order-parcel.rules.ts`); the Foxpost
 * API declares `recipientPhone` a string with no pattern (webapi-test v3/api-docs, read 2026-12-28). A "-" or two digits would pass both and reach the courier, so the shop
 * asks for a number: digits with the usual separators, 9 to 15 of them (a Hungarian number with its area code has at least 9; E.164 allows 15). The storefront holds the
 * same rule (`lib/util/szallitasi-telefon.ts`).
 */
export const DELIVERY_PHONE_MISSING_CODE = "delivery_phone_missing"

export const DELIVERY_PHONE_MISSING_MESSAGE = `${DELIVERY_PHONE_MISSING_CODE}: A futáros és csomagpontos szállításhoz telefonszám kell. Add meg a Szállítás lépésen.`

export const isUsablePhone = (value: unknown): boolean =>
  typeof value === "string" && /^\+?\d{9,15}$/.test(value.replace(/[\s\-/().]/g, ""))

export type DeliveryPhoneCart = {
  shipping_address?: { phone?: string | null } | null
  billing_address?: { phone?: string | null } | null
  shipping_methods?: ({ shipping_option_id?: string | null } | null)[] | null
}

/** Whether any of the cart's shipping methods goes to a carrier: a bound shipping option that is not the store pickup. */
export const needsDeliveryPhone = (cart: DeliveryPhoneCart, env: NodeJS.ProcessEnv = process.env): boolean => {
  const roles = buildShippingOptionRoleMap(env)
  return (cart.shipping_methods ?? []).some((method) => {
    const role = roles.get(method?.shipping_option_id ?? "")
    return role !== undefined && role !== "PICKUP"
  })
}

/** The phone the OS would give the courier: the delivery address's, else the billing address's (an empty one does not count). */
const phoneOf = (cart: DeliveryPhoneCart): string | undefined =>
  cart.shipping_address?.phone?.trim() || cart.billing_address?.phone?.trim() || undefined

export const deliveryPhoneMissing = (cart: DeliveryPhoneCart, env: NodeJS.ProcessEnv = process.env): boolean =>
  needsDeliveryPhone(cart, env) && !isUsablePhone(phoneOf(cart))

export type DeliveryPhoneGuardCart = DeliveryPhoneCart & { sessions: { provider_id: string | null }[] }

/**
 * THE SERVER'S NET, placed where the ÁSZF one is (`aszf-guard.ts`) and for the same reason: a card payment is refused where its intent is made (no hold can exist
 * without a phone), and placing on the card path passes, because there the money may already be held and a refusal would leave it held with no order.
 */
export const refusesDeliveryPhone = (cart: DeliveryPhoneGuardCart | null, when: "start_card_payment" | "place_order", env: NodeJS.ProcessEnv = process.env): boolean => {
  // an unknown cart is the route's to answer (404), not this guard's
  if (!cart || !deliveryPhoneMissing(cart, env)) return false
  return !(when === "place_order" && cart.sessions.some((session) => session.provider_id === STRIPE_PROVIDER_ID))
}

/** The fields the guard needs, for `query.graph` on `cart`. */
export const DELIVERY_PHONE_CART_FIELDS = [
  "id",
  "shipping_address.phone",
  "billing_address.phone",
  "shipping_methods.shipping_option_id",
  "payment_collection.payment_sessions.provider_id",
]
