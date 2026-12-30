import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { OMNIBUS_LINE_KEY, saleVariantsOfCart, type CartQuery } from "./omnibus-line-snapshot"

/**
 * THE SAME PRODUCT STAYS ON ONE CART LINE (card 1451a856). Medusa adds to an existing line only when the new item's metadata
 * equals the line's. The cart refresh writes the Omnibus reference onto a line whose price is a sale price, so a second
 * "add to cart" (which carries no metadata) opened a second line, and each line passed the stock check on its own.
 *
 * So the new item arrives with the reference its line has, or would get: Medusa then merges by itself, under its cart lock.
 * The refresh that follows keeps the reference true to the price, as before (a sale that started or ended in between).
 */
type Container = { resolve: <T = unknown>(key: string) => T }
type Metadata = Record<string, unknown> | null | undefined

const referenceOf = (metadata: Metadata): string | null => {
  const value = metadata?.[OMNIBUS_LINE_KEY]
  return typeof value === "string" && value !== "" ? value : null
}

/** A line of nothing but the reference: a gift card, a fee or any line with data of its own is never matched. */
const isPlainLine = (metadata: Metadata): boolean =>
  Object.keys(metadata ?? {}).every((key) => key === OMNIBUS_LINE_KEY)

/** The reference the new item of this variant should carry, or `null` for none. */
export const lineReferenceOnAdd = async (
  container: Container,
  cartId: string,
  variantId: string
): Promise<string | null> => {
  const query = container.resolve<CartQuery>(ContainerRegistrationKeys.QUERY)
  const { data: carts } = await query.graph({
    entity: "cart",
    filters: { id: cartId },
    fields: ["id", "region_id", "currency_code", "items.variant_id", "items.metadata"],
  })
  const cart = carts?.[0] as
    | { region_id?: string | null; currency_code?: string | null; items?: { variant_id?: string | null; metadata?: Metadata }[] }
    | undefined
  if (!cart) return null
  const line = (cart.items ?? []).find((item) => item.variant_id === variantId && isPlainLine(item.metadata))
  // a line that is there decides, also when it has no reference: the new item has to match it
  if (line) return referenceOf(line.metadata)

  // the first of this variant: what the refresh is about to write, so that a second click already in flight matches it
  const { data: variants } = await query.graph({
    entity: "variant",
    filters: { id: [variantId] },
    fields: ["id", "metadata"],
  })
  const reference = referenceOf((variants?.[0] as { metadata?: Metadata } | undefined)?.metadata)
  if (!reference) return null
  return (await saleVariantsOfCart(query, cart, [variantId])).has(variantId) ? reference : null
}
