import { amountOf, GIFT_CARD_CREDIT_REFERENCE, giftCardCredits, type CreditLineRow } from "./gift-card-credit"
import { LOYALTY_CREDIT_REFERENCE, loyaltyCredits } from "./loyalty/loyalty-credit"
import { medusaNumber } from "./medusa-number"

/**
 * WHAT STANDS BETWEEN AN ORDER'S LINES AND ITS TOTAL, computed once for the mails, the guest order page and the payment
 * page: what a coupon took off the items and the shipping, what a gift card paid, what points paid. Every field is left
 * out when there is nothing to show, so an ordinary order reads as it always did. `refunded` is what Medusa credited
 * against the total for money given back (any credit line that is neither a gift card's nor points').
 *
 * `items` and `shipping` keep the order's own sequence; `total` and `amount` are what Medusa says after the coupon, and
 * the price before it stands beside them only when the two differ.
 */
export type OrderMoney = {
  items: { total: number; original_total?: number }[]
  shipping: { amount: number; original_amount?: number }[]
  discount?: number
  gift_card?: number
  points_credit?: number
  refunded?: number
}

type PricedRow = { id: string; total?: unknown; original_total?: unknown }

type MoneyOrder = {
  items?: (PricedRow | null)[] | null
  shipping_methods?: (PricedRow | null)[] | null
  credit_lines?: (CreditLineRow | null)[] | null
}

export const orderMoneyOf = (order: MoneyOrder): OrderMoney => {
  // what a coupon took off a line or a method: the price before it minus the price after it, in whole forints
  let discount = 0
  const beforeCoupon = (row: PricedRow, after: number): number | undefined => {
    const original = row.original_total === undefined || row.original_total === null ? after : amountOf(row.original_total)
    const off = Math.round(original - after)
    if (off <= 0) return undefined
    discount += off
    return Math.round(original)
  }
  const items = (order.items ?? [])
    .filter((item): item is PricedRow => !!item)
    .map((item) => {
      const total = medusaNumber(item.total as never, `The total of item ${item.id}`)
      const original = beforeCoupon(item, total)
      return { total, ...(original === undefined ? {} : { original_total: original }) }
    })
  const shipping = (order.shipping_methods ?? [])
    .filter((method): method is PricedRow => !!method)
    .map((method) => {
      const amount = medusaNumber(method.total as never, `The total of shipping method ${method.id}`)
      const original = beforeCoupon(method, amount)
      return { amount, ...(original === undefined ? {} : { original_amount: original }) }
    })
  const paidBy = (lines: CreditLineRow[]) => Math.round(lines.reduce((sum, line) => sum + amountOf(line.amount), 0))
  const giftCard = paidBy(giftCardCredits(order.credit_lines))
  const points = paidBy(loyaltyCredits(order.credit_lines))
  const refunded = paidBy(
    (order.credit_lines ?? []).filter(
      (line): line is CreditLineRow => !!line && line.reference !== GIFT_CARD_CREDIT_REFERENCE && line.reference !== LOYALTY_CREDIT_REFERENCE
    )
  )
  return {
    items,
    shipping,
    ...(discount > 0 ? { discount } : {}),
    ...(giftCard > 0 ? { gift_card: giftCard } : {}),
    ...(points > 0 ? { points_credit: points } : {}),
    ...(refunded > 0 ? { refunded } : {}),
  }
}

/** The `query.graph` fields `orderMoneyOf` reads, beyond the lines' and the methods' own ids and totals. */
export const ORDER_MONEY_FIELDS = [
  "items.original_total",
  "shipping_methods.original_total",
  "credit_lines.id",
  "credit_lines.amount",
  "credit_lines.reference",
]
