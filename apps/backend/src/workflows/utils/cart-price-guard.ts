import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { refreshCartItemsWorkflow } from "@medusajs/medusa/core-flows"

/**
 * THE PRICES THE CUSTOMER SAW MAY NOT BE THE PRICES HE IS CHARGED (card ae3b5c4d, acrobot 77449, measured on the test shop 2026-12-21).
 *
 * A cart line keeps the unit price it was given at its last cart operation. A sale that ends (or starts) afterwards changes the
 * variant's price at once, in Medusa's pricing, but not the line: nothing re-prices the cart until the customer touches it. Measured:
 * a 3 000 Ft sale ended at 20:34:00Z, the cart was not touched, the card payment at 20:34:32Z went through, and order #292 was placed at
 * the expired 3 000 Ft (the list price was 5 100 Ft; the payment hold was 6 500 Ft instead of 8 600 Ft).
 *
 * THE GUARD: at the moment the order is placed (and the card payment is started: `startCardPayment`, before any intent or hold exists),
 * the cart is re-priced by Medusa's own cart refresh (the same step every cart operation runs), and when any line's unit price or
 * quantity differs from what it was, the placement STOPS with `CART_PRICE_CHANGED_CODE`: the customer is told the prices changed, and
 * sees the new total before anything is charged. The refresh also drops a payment session whose amount no longer fits, so the new
 * total is the one the customer confirms.
 *
 * A cart whose prices did not change goes on exactly as before. A refusal is the safe side both ways: a sale that ENDED would charge
 * less than the shop asks; a sale that STARTED after the cart was made would charge more than the page now shows.
 */
export const CART_PRICE_CHANGED_CODE = "cart_price_changed"

export type PricedLine = { id: string; unit_price: number | null; quantity: number | null }

export type CartPriceDeps = {
  /** The cart's lines as they are stored now. */
  readLines(cartId: string): Promise<PricedLine[]>
  /** Medusa's cart refresh: re-prices every line and fits the payment collection. */
  refresh(cartId: string): Promise<void>
}

const key = (line: PricedLine) => `${line.unit_price ?? "-"}x${line.quantity ?? "-"}`

/** The lines whose price or quantity is not the same in both reads, by line id (a line that appeared or vanished counts). Pure. */
export const changedPriceLines = (before: readonly PricedLine[], after: readonly PricedLine[]): string[] => {
  const was = new Map(before.map((line) => [line.id, key(line)]))
  const now = new Map(after.map((line) => [line.id, key(line)]))
  const ids = new Set([...was.keys(), ...now.keys()])

  return [...ids].filter((id) => was.get(id) !== now.get(id)).sort()
}

export const priceChangedError = (lineIds: readonly string[]) =>
  new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    `${CART_PRICE_CHANGED_CODE}: the prices in the cart changed (a sale ended or started) before the order was placed; ` +
      `the cart was updated, nothing was charged. Lines: ${lineIds.join(",")}`
  )

/**
 * Re-prices the cart and stops when a price moved. Reads, refreshes, reads again, so the comparison is between what the customer's
 * cart held and what Medusa's pricing says now. A completed cart is left alone (a repeated placement finds its order).
 */
export const refreshCartPrices = async (deps: CartPriceDeps, cartId: string): Promise<void> => {
  const before = await deps.readLines(cartId)

  await deps.refresh(cartId)

  const changed = changedPriceLines(before, await deps.readLines(cartId))

  if (changed.length > 0) {
    throw priceChangedError(changed)
  }
}

/** The real dependencies: the cart's lines through the query graph, the refresh through Medusa's workflow. */
export const cartPriceDeps = (container: MedusaContainer): CartPriceDeps => ({
  readLines: async (cartId) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "cart",
      filters: { id: cartId },
      fields: ["id", "items.id", "items.unit_price", "items.quantity"],
    })
    const items = ((data?.[0] as { items?: PricedLine[] } | undefined)?.items ?? []) as PricedLine[]

    return items.map((item) => ({
      id: item.id,
      unit_price: item.unit_price == null ? null : Number(item.unit_price),
      quantity: item.quantity == null ? null : Number(item.quantity),
    }))
  },
  refresh: async (cartId) => {
    await refreshCartItemsWorkflow(container).run({ input: { cart_id: cartId } })
  },
})
