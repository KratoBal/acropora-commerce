import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { DELIVERY_PHONE_CART_FIELDS, type DeliveryPhoneGuardCart } from "./delivery-phone"

export const loadDeliveryPhoneCart = async (
  container: { resolve: (key: string) => any },
  cartId: string
): Promise<DeliveryPhoneGuardCart | null> => {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "cart", filters: { id: cartId }, fields: DELIVERY_PHONE_CART_FIELDS })
  const cart = data?.[0] as any
  if (!cart) return null
  return { ...cart, sessions: (cart.payment_collection?.payment_sessions ?? []).filter(Boolean) }
}
