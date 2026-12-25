import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { CARRIER_NOTE_KEY, CUSTOMER_NOTE_KEY } from "../workflows/utils/order-notes"

/**
 * THE CLIENT GETS A CLOSED LIST OF CART METADATA KEYS (card de7f8151). Anyone holding a cart id reads the cart, and the
 * shop keeps its own records in its metadata: the "do not retry this pickup order" mark names the staff member who set
 * it and their reason. Medusa's cart answers return the whole object.
 *
 * ADDING A KEY HERE PUBLISHES IT. The storefront reads the two notes the customer typed (the checkout's fields); a new
 * key belongs here only when a customer page reads it and its value holds nothing about staff.
 */
export const CUSTOMER_CART_METADATA_KEYS: readonly string[] = [CUSTOMER_NOTE_KEY, CARRIER_NOTE_KEY]

const customerCart = (cart: unknown): unknown => {
  const metadata = (cart as { metadata?: unknown } | null)?.metadata
  if (!metadata || typeof metadata !== "object") return cart
  return {
    ...(cart as Record<string, unknown>),
    metadata: Object.fromEntries(Object.entries(metadata).filter(([key]) => CUSTOMER_CART_METADATA_KEYS.includes(key))),
  }
}

/**
 * Every answer under `/store/carts` passes here. A cart comes back as `cart`, or as `parent` when a line is deleted
 * (Medusa's delete answer).
 */
export const storeCartMetadata = (_req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  const send = res.json.bind(res)
  res.json = ((body: any) => {
    if (!body || typeof body !== "object") return send(body)
    const { cart, parent } = body as { cart?: unknown; parent?: unknown }
    return send({
      ...body,
      ...(cart ? { cart: customerCart(cart) } : {}),
      ...(parent ? { parent: customerCart(parent) } : {}),
    })
  }) as MedusaResponse["json"]
  next()
}
