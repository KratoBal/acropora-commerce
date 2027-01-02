import type { LoadedOrder } from "./prepare"
import type { MailOrder } from "./order-placed-mail"
import { forint } from "./format"

/**
 * THE MONEY LINES OF AN ORDER IN THE SHOP'S OWN MAIL TEXTS (the OS renders the same from the same facts). The lines add up
 * to the order's total: what a coupon took off and what a gift card (or points) paid each stand on their own line. With a
 * coupon the items and the shipping are printed at their price BEFORE it, so that "Kedvezmény" is not taken off twice.
 *
 * Found on the test shop (2026-12-25): a card-paid order's mail said "Fizetendő: 48 500 Ft" under an 87 000 Ft item, with
 * nothing between them.
 */
export const orderMoneyLines = (order: LoadedOrder | MailOrder): string[] => {
  const before = !!order.discount
  return [
    ...order.items.map(
      (item) => `${item.title} × ${item.quantity}: ${forint(before ? (item.original_total ?? item.total) : item.total)}`
    ),
    ...order.shipping.map(
      (method) =>
        `Szállítás: ${method.name}, ${forint(before ? (method.original_amount ?? method.amount) : method.amount)}`
    ),
    ...(order.discount ? [`Kedvezmény: -${forint(order.discount)}`] : []),
    ...(order.gift_card ? [`Ajándékkártya: -${forint(order.gift_card)}`] : []),
    ...(order.points_credit ? [`Hűségpont: -${forint(order.points_credit)}`] : []),
    ...(order.refunded ? [`Visszatérítve: -${forint(order.refunded)}`] : []),
  ]
}

/** A gift card paid everything: nothing is left to collect, and the card is the way it was paid. */
export const paidByGiftCardAlone = (order: LoadedOrder | MailOrder): boolean =>
  // whole forints, as the total is printed: a summed total can be a hair off zero
  !order.payment && !!order.gift_card && Math.round(order.total) === 0
