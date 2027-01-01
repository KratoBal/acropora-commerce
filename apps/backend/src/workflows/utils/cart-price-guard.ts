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
 * quantity, or the cart's TOTAL, differs from what it was, the placement STOPS with `CART_PRICE_CHANGED_CODE`: the customer is told the
 * prices changed, and sees the new total before anything is charged. The TOTAL is in the condition (barracuda 77476, acrobot 77477)
 * because the same stale state carries more than line prices: a promotion or coupon that expired, and a delivery fee that changed (a
 * free-delivery threshold, a new fee) are all what the cart held at its last refresh. The refresh also drops a payment session whose amount no longer fits, so the new
 * total is the one the customer confirms.
 *
 * A cart whose prices did not change goes on exactly as before. A refusal is the safe side both ways: a sale that ENDED would charge
 * less than the shop asks; a sale that STARTED after the cart was made would charge more than the page now shows.
 */
export const CART_PRICE_CHANGED_CODE = "cart_price_changed"

export type PricedLine = { id: string; unit_price: number | null; quantity: number | null }

/** What the customer's cart holds: its lines and its total (lines, delivery, discounts and credits together). */
export type CartPriceState = { lines: PricedLine[]; total: number | null }

export type CartPriceDeps = {
  /** The cart's lines and total as they are stored now. */
  read(cartId: string): Promise<CartPriceState>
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

/**
 * Whether the totals differ (money is whole forints here; half a fillér is rounding, not a change). Pure. A total that could not be
 * read is NOT "equal to" another unreadable one (barracuda 77489: two nulls would make the guard do nothing, silently, on every cart):
 * `refreshCartPrices` refuses to go on without both totals, and here an unreadable side counts as a difference.
 */
export const totalChanged = (before: number | null, after: number | null): boolean =>
  before === null || after === null ? true : Math.abs(before - after) >= 0.005

export const priceChangedError = (lineIds: readonly string[], total?: { before: number | null; after: number | null }) =>
  new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    `${CART_PRICE_CHANGED_CODE}: the prices in the cart changed (a sale, a promotion or a delivery fee ended or started) before ` +
      `the order was placed; the cart was updated, nothing was charged. Lines: ${lineIds.length ? lineIds.join(",") : "-"}` +
      (total ? `. Total: ${total.before ?? "?"} -> ${total.after ?? "?"}` : "")
  )

/**
 * THE CUSTOMER PAYS WHAT THE PAGE SHOWED (card 6007ea6d, measured on the test shop 2026-12-31). The refresh below compares the cart with
 * itself, so it says nothing about a page drawn before the cart changed on another device or in another tab: a page showing 59 980 Ft
 * held 89 970 Ft. The page therefore sends the total beside the button, and anything else stops here, before a split or a hold.
 *
 * `null` is a page that did not say what it showed: it is stopped too. Half a forint is not visible on the page and is not a difference.
 */
export const refuseUnseenTotal = (seen: number | null, now: number): void => {
  if (seen !== null && Math.abs(seen - now) < 0.5) return

  throw new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    `${CART_PRICE_CHANGED_CODE}: the page showed ${seen ?? "no total"}, the cart costs ${now}; nothing was placed or charged`
  )
}

/** The `seen_total` of a request body: a finite number, or null. */
export const seenTotalOf = (body: unknown): number | null => {
  const value = (body as { seen_total?: unknown } | null | undefined)?.seen_total
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

/**
 * Re-prices the cart and stops when a price moved. Reads, refreshes, reads again, so the comparison is between what the customer's
 * cart held and what Medusa's pricing says now. A completed cart is left alone (a repeated placement finds its order).
 */
export const refreshCartPrices = async (deps: CartPriceDeps, cartId: string): Promise<void> => {
  const before = await deps.read(cartId)

  await deps.refresh(cartId)

  const after = await deps.read(cartId)

  // THE TOTAL MUST BE A NUMBER ON BOTH SIDES. `total` is a computed field of the cart; if the read did not give it, the comparison
  // would compare nothing and the guard would pass every cart without a word. The placement stops loudly instead (the test shop
  // shows it at once; `cartTotal`, which every card start already uses, refuses a total that is not a finite number the same way).
  if (before.total === null || after.total === null) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `The total of cart ${cartId} could not be read, so its prices were not checked; the order was not placed`
    )
  }

  const changed = changedPriceLines(before.lines, after.lines)
  const moved = totalChanged(before.total, after.total)

  if (changed.length > 0 || moved) {
    throw priceChangedError(changed, moved ? { before: before.total, after: after.total } : undefined)
  }
}

/** The real dependencies: the cart's lines and total through the query graph, the refresh through Medusa's workflow. */
export const cartPriceDeps = (container: MedusaContainer): CartPriceDeps => ({
  read: async (cartId) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "cart",
      filters: { id: cartId },
      fields: ["id", "total", "items.id", "items.unit_price", "items.quantity"],
    })
    const cart = data?.[0] as { total?: unknown; items?: PricedLine[] } | undefined
    const total = cart?.total == null ? null : Number(cart.total)

    return {
      total: total !== null && Number.isFinite(total) ? total : null,
      lines: (cart?.items ?? []).map((item) => ({
        id: item.id,
        unit_price: item.unit_price == null ? null : Number(item.unit_price),
        quantity: item.quantity == null ? null : Number(item.quantity),
      })),
    }
  },
  /*
    `force_refresh: true` IS WHAT RE-PRICES THE LINES. Measured on the test shop (2026-12-21, after #1189 was deployed): a stale cart (the line held
    the expired 3 000 Ft, the variant's price was 5 100 again) went through `stripe-start` with the line still at 3 000, because Medusa's
    `refreshCartItemsWorkflow` recalculates the line prices only in its `force_refresh` branch (core-flows refresh-cart-items.js:
    "force-refresh-calculate-prices"); without it the refresh fits taxes and shipping and leaves the line prices as they were. The
    quantity change of a line takes the same branch, which is why a cart operation re-priced the cart and the placement did not.
    Lines with a custom price (`is_custom_price`: the gift card purchase, whose amount the customer gives, and the cash-on-delivery fee line,
    which our hooks compute and the validate gate matches) are skipped by that branch and stay OUTSIDE this guard; a future line with its own
    price (a manual price, for instance) would too.
  */
  refresh: async (cartId) => {
    await refreshCartItemsWorkflow(container).run({ input: { cart_id: cartId, force_refresh: true } })
  },
})
