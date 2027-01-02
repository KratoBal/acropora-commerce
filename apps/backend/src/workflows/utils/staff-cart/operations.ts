import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import {
  addToCartWorkflow,
  createCartWorkflow,
  deleteLineItemsWorkflow,
  updateCartWorkflow,
  updateLineItemInCartWorkflow,
} from "@medusajs/medusa/core-flows"

import { holdOnAdd } from "../cart-hold"
import { cartPriceDeps } from "../cart-price-guard"
import {
  STAFF_CART_METADATA_KEY,
  type ContactChange,
  type StaffCart,
  type StaffCartAddress,
  type StaffCartLine,
  type StaffLinkOperations,
  staffCartOf,
} from "./link"

const CART_FIELDS = [
  "id",
  "email",
  "customer_id",
  "completed_at",
  "metadata",
  "total",
  "item_total",
  "items.id",
  "items.variant_id",
  "items.product_title",
  "items.variant_title",
  "items.title",
  "items.thumbnail",
  "items.quantity",
  "items.unit_price",
  "items.total",
  "items.created_at",
  "shipping_address.*",
  "customer.has_account",
  "payment_collection.payment_sessions.id",
]

const money = (value: unknown): number => Number(value ?? 0)

export const loadStaffCart = async (container: MedusaContainer, cartId: string): Promise<StaffCart | null> => {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "cart", filters: { id: cartId }, fields: CART_FIELDS })
  const cart = data?.[0] as any
  if (!cart) return null
  const items: StaffCartLine[] = [...(cart.items ?? [])]
    .filter(Boolean)
    .sort((a, b) => new Date(a.created_at ?? 0).getTime() - new Date(b.created_at ?? 0).getTime())
    .map((item) => ({
      id: item.id,
      variant_id: item.variant_id ?? null,
      product_title: item.product_title ?? null,
      variant_title: item.variant_title ?? null,
      title: item.title ?? null,
      thumbnail: item.thumbnail ?? null,
      quantity: Number(item.quantity),
      unit_price: money(item.unit_price),
      total: money(item.total),
    }))
  return {
    id: cart.id,
    email: cart.email ?? null,
    customer_id: cart.customer_id ?? null,
    completed_at: cart.completed_at ?? null,
    metadata: cart.metadata ?? null,
    items,
    item_total: money(cart.item_total),
    total: money(cart.total),
    shipping_address: (cart.shipping_address as StaffCartAddress | null) ?? null,
    account_bound: !!cart.customer?.has_account,
    has_payment_session: (cart.payment_collection?.payment_sessions ?? []).some(Boolean),
  }
}

export const staffLinkOperations = (container: MedusaContainer): StaffLinkOperations => ({
  load: (cartId) => loadStaffCart(container, cartId),
  writeMetadata: async (cartId, key, value) => {
    await container.resolve(Modules.CART).updateCarts(cartId, { metadata: { [key]: value } })
  },
  underLock: (cartId, job) =>
    container.resolve(Modules.LOCKING).execute([`staff_cart_link:${cartId}`], job, { timeout: 5 }),
  refreshPrices: (cartId) => cartPriceDeps(container).refresh(cartId),
  hold: (cartId, variantIds) => holdOnAdd(container, cartId, variantIds),
})

/** A cart the colleague may still change: one of theirs that is not an order yet. */
export const openStaffCartOf = async (container: MedusaContainer, cartId: string): Promise<StaffCart> => {
  const cart = staffCartOf(await loadStaffCart(container, cartId))
  if (!cart) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Nincs ilyen telefonos kosár.")
  if (cart.completed_at) {
    throw new MedusaError(MedusaError.Types.CONFLICT, "Ebből a kosárból már rendelés lett, nem módosítható.")
  }
  return cart
}

export type StaffCartItemInput = { variant_id: string; quantity: number }

export type NewStaffCart = {
  actor: string
  email?: string
  /** A customer the colleague picked from the list; without it the cart is a guest's, whatever the e-mail. */
  customer_id?: string
  items: StaffCartItemInput[]
  shipping_address?: StaffCartAddress
}

/** The same workflow as the store's "add to cart": order maximum, unique-piece hold and gift-card rule run in its hook. */
export const addStaffCartItems = async (container: MedusaContainer, cartId: string, items: StaffCartItemInput[]) => {
  await addToCartWorkflow(container).run({ input: { cart_id: cartId, items } })
}

/** The cart first, its lines second: `createCartWorkflow` with items would skip the add-to-cart hook. */
export const createStaffCart = async (
  container: MedusaContainer,
  input: NewStaffCart,
  now: () => Date = () => new Date()
): Promise<StaffCart> => {
  const { result } = await createCartWorkflow(container).run({
    input: {
      ...(input.customer_id ? { customer_id: input.customer_id } : { email: input.email }),
      ...(input.shipping_address ? { shipping_address: input.shipping_address as Record<string, string> } : {}),
      metadata: { [STAFF_CART_METADATA_KEY]: { by: input.actor, at: now().toISOString() } },
    },
  })
  await addStaffCartItems(container, result.id, input.items)
  return (await loadStaffCart(container, result.id))!
}

export const updateStaffCartContact = async (container: MedusaContainer, cartId: string, change: ContactChange) => {
  await updateCartWorkflow(container).run({
    input: {
      id: cartId,
      ...(change.email !== undefined ? { email: change.email } : {}),
      // the whole address replaces the earlier one
      ...(change.shipping_address ? { shipping_address: change.shipping_address as Record<string, string> } : {}),
    },
  })
}

/** Quantity 0 removes the line. */
export const setStaffCartLine = async (
  container: MedusaContainer,
  cart: StaffCart,
  lineId: string,
  quantity: number
) => {
  if (!cart.items.some((line) => line.id === lineId)) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Nincs ilyen tétel a kosárban.")
  }
  if (quantity === 0) {
    await deleteLineItemsWorkflow(container).run({ input: { cart_id: cart.id, ids: [lineId] } })
    return
  }
  await updateLineItemInCartWorkflow(container).run({
    input: { cart_id: cart.id, item_id: lineId, update: { quantity } },
  })
}
