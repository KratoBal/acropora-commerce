import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { CARRIER_NOTE_KEY, CUSTOMER_NOTE_KEY } from "../workflows/utils/order-notes"

/**
 * THE CLIENT GETS A CLOSED LIST OF CART METADATA KEYS (card de7f8151). Anyone holding a cart id reads the cart, and the
 * shop keeps its own records in its metadata: the "do not retry this pickup order" mark names the staff member who set
 * it and their reason. Medusa's cart answers return the whole object.
 *
 * THE SAME FOR THE CART'S CUSTOMER: its number and its address, whatever `fields` asks for. An e-mail typed into a cart ties the cart to the
 * record under that address, so what else stands on the record is nobody's to read from here. The signed-in customer reads their own record on
 * `/store/customers/me`.
 *
 * ADDING A KEY HERE PUBLISHES IT. The storefront reads the two notes the customer typed (the checkout's fields); a new
 * key belongs here only when a customer page reads it and its value holds nothing about staff.
 */
export const CUSTOMER_CART_METADATA_KEYS: readonly string[] = [CUSTOMER_NOTE_KEY, CARRIER_NOTE_KEY]

export const CART_CUSTOMER_FIELDS: readonly string[] = ["id", "email"]

const only = (value: object, keys: readonly string[]) => Object.fromEntries(Object.entries(value).filter(([key]) => keys.includes(key)))

const withOwnCustomer = (holder: unknown): Record<string, unknown> => {
  const { customer } = holder as { customer?: unknown }
  return {
    ...(holder as Record<string, unknown>),
    ...(customer && typeof customer === "object" ? { customer: only(customer, CART_CUSTOMER_FIELDS) } : {}),
  }
}

const customerCart = (cart: unknown): unknown => {
  const { metadata } = cart as { metadata?: unknown }
  return {
    ...withOwnCustomer(cart),
    ...(metadata && typeof metadata === "object" ? { metadata: only(metadata, CUSTOMER_CART_METADATA_KEYS) } : {}),
  }
}

/**
 * Every answer under `/store/carts` passes here. A cart comes back as `cart`, or as `parent` when a line is deleted
 * (Medusa's delete answer); the order a finished cart becomes carries the customer the same way.
 */
export const storeCartMetadata = (_req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  const send = res.json.bind(res)
  res.json = ((body: any) => {
    if (!body || typeof body !== "object") return send(body)
    const { cart, parent, order } = body as { cart?: unknown; parent?: unknown; order?: unknown }
    return send({
      ...body,
      ...(cart ? { cart: customerCart(cart) } : {}),
      ...(parent ? { parent: customerCart(parent) } : {}),
      ...(order ? { order: withOwnCustomer(order) } : {}),
    })
  }) as MedusaResponse["json"]
  next()
}
