import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"

import {
  notEnoughMessage,
  shortProducts,
  soldUniqueLines,
  type CartLineFacts,
  type ProductLine,
  type SoldLine,
} from "./sold-lines"
import { variantHasStock } from "./variant-stock"

type CartRow = {
  sales_channel_id: string | null
  items?: {
    quantity: number
    title: string
    product_handle: string | null
    variant_id: string | null
    product?: { metadata?: Record<string, unknown> | null } | null
  }[]
}

const readCart = async (scope: MedusaContainer, cartId: string): Promise<CartRow | undefined> => {
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "cart",
    filters: { id: cartId },
    fields: ["sales_channel_id", "items.quantity", "items.title", "items.product_handle", "items.variant_id", "items.product.metadata"],
  })
  return (data as CartRow[])[0]
}

/** Medusa's own stock question (`variantHasStock`) over the stock locations of the cart's sales channel. */
const stockCheckOf = async (scope: MedusaContainer, salesChannelId: string | null) => {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: channels } = salesChannelId
    ? await query.graph({
        entity: "sales_channel",
        filters: { id: salesChannelId },
        fields: ["stock_locations.id"],
      })
    : { data: [] }
  const locationIds = ((channels as { stock_locations?: { id: string }[] }[])[0]?.stock_locations ?? []).map(
    (location) => location.id
  )
  const inventory = scope.resolve(Modules.INVENTORY)
  return (variantId: string, quantity: number) => variantHasStock(query, inventory, variantId, quantity, locationIds)
}

const productLinesOf = (cart: CartRow): ProductLine[] =>
  (cart.items ?? []).flatMap((item) =>
    item.variant_id ? [{ variantId: item.variant_id, title: item.title, quantity: item.quantity }] : []
  )

/**
 * THE LINES OF ONE VARIANT ARE CHECKED TOGETHER (card 1451a856). Medusa checks the stock line by line, so this adds a variant's
 * lines up before the order is placed. Only a variant on two lines or more is asked: one line is Medusa's own check. Unlike the
 * naming below, a failing read is not swallowed: it stops the order, as any other check of it does.
 */
export async function assertProductsInStock(scope: MedusaContainer, cartId: string): Promise<void> {
  const cart = await readCart(scope, cartId)
  if (!cart) return
  const lines = productLinesOf(cart)
  const onTwo = lines.filter((line) => lines.filter((other) => other.variantId === line.variantId).length > 1)
  if (onTwo.length === 0) return
  const short = await shortProducts(onTwo, await stockCheckOf(scope, cart.sales_channel_id))
  if (short.length > 0) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, notEnoughMessage(short))
  }
}

/**
 * What the cart is short of now: the unique pieces without stock (`soldUniqueLines`, line by line), and when there is none, the
 * products whose lines ask for more together than there is (`shortProducts`). The thin Medusa wiring; the check is made
 * with the inventory module's own `confirmInventory` (the call `confirm-inventory` makes) over the sales channel's stock locations
 * and the variant's inventory items, so the answer follows the completion's check. A variant that does not manage inventory, allows
 * backorder or has no inventory item counts as "has stock": the point is to NAME the shortage, never to invent one. Any failure
 * here (a query that throws) answers nothing, and the original error goes on.
 */
export async function shortageOfCart(
  scope: MedusaContainer,
  cartId: string
): Promise<{ sold: SoldLine[]; short: { title: string }[] }> {
  const nothing = { sold: [], short: [] }
  try {
    const cart = await readCart(scope, cartId)
    if (!cart?.items?.length) return nothing
    const variantIds = new Map<CartLineFacts, string>()
    const lines: CartLineFacts[] = []
    for (const item of cart.items) {
      if (!item.variant_id) continue
      const facts: CartLineFacts = {
        title: item.title,
        handle: item.product_handle,
        quantity: item.quantity,
        uniquePiece: item.product?.metadata?.unique_piece,
      }
      lines.push(facts)
      variantIds.set(facts, item.variant_id)
    }
    const hasStock = await stockCheckOf(scope, cart.sales_channel_id)
    const sold = await soldUniqueLines(lines, (line) => hasStock(variantIds.get(line)!, line.quantity))
    return { sold, short: sold.length > 0 ? [] : await shortProducts(productLinesOf(cart), hasStock) }
  } catch {
    return nothing
  }
}
