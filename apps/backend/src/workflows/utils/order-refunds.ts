import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { BANK_TRANSFER_PROVIDER_ID } from "../../modules/acropora-transfer"
import { isSharedCardPayment, stripeShareFactsOf } from "../../modules/stripe-capture/share"
import { GIFT_CARD_MODULE } from "../../modules/gift-card"
import type GiftCardModuleService from "../../modules/gift-card/service"
import { LOYALTY_MODULE } from "../../modules/loyalty"
import type LoyaltyModuleService from "../../modules/loyalty/service"
import { isCalledOff, settledByHand, settledByHandAmount } from "./called-off"
import { amountOf, giftCardCredits, type CreditLineRow } from "./gift-card-credit"
import { reverseReference } from "./loyalty/ledger-rules"
import { loyaltyCredits, pointsOfCredit } from "./loyalty/loyalty-credit"
import { PARENT_ORDER_METADATA_KEY, PICKUP_ORDER_METADATA_KEY } from "./split-completion"
import { STRIPE_PROVIDER_ID } from "./stripe-config"
import { refundedBeforeCancel, refundedByPerson, transferRefundMarkOf } from "./transfer-refund-mark"

export { isCalledOff }

/**
 * WHAT GOES BACK TO THE CUSTOMER OF A CALLED-OFF ORDER, PART BY PART (card e909a98d): each means of payment with its own amount
 * and its own state. The account's list, the order's page and the guest page all show this one answer.
 *
 * THE STATE IS READ FROM WHAT HAPPENED, NEVER FROM THE CANCELLATION:
 *  - gift card: the card's ledger. Done is what it no longer holds of the redemption; the rest is still to be written back.
 *  - bank card: Medusa's refund records on the Stripe payment (never Stripe's own list: a released hold shows there as a refund,
 *    see `order-cancel-guard-operations.ts`).
 *  - a card hold that was never captured: nothing was taken, so there is nothing to refund; done is the payment's `canceled_at`.
 *  - bank transfer, cash on delivery, paid in the store: these providers move no money, a person sends it back. ON A CANCELLED
 *    ORDER A REFUND RECORD PROVES NOTHING: the cancellation books it itself (`prepareOrderCancel`), so the part stays pending.
 *    On an order closed as unsuccessful that could NOT be cancelled (the parcel came back, or the order was completed) the close
 *    books nothing (`cancelOnUnsuccessfulClose` returns first), so a record there was written by a person, and it counts. So
 *    does a person's mark (`manual-refund-settle.ts`), which only such an order can get.
 *  - a canceled order's bank transfer: done when a person recorded sending it back (`transfer-refund-mark.ts`). What went back
 *    BEFORE the cancellation is done too, when the cancellation's own booking can be told from it (`refundedBeforeCancel`).
 *  - loyalty points: the points ledger, where the reversal is one row per cart.
 */
export type OrderRefundKind = "gift_card" | "card" | "card_hold" | "transfer" | "other" | "points"
/** `amount` is in the order's currency, except `points`, which counts points. */
export type OrderRefundPart = { kind: OrderRefundKind; amount: number; done: boolean }
/** A part that is money: all the mail tells, since neither it nor the OS has words for points yet. */
export type OrderMoneyPart = OrderRefundPart & { kind: Exclude<OrderRefundKind, "points"> }

type PaymentRow = {
  provider_id?: string | null
  amount?: unknown
  data?: unknown
  created_at?: Date | string | null
  canceled_at?: Date | string | null
  captures?: ({ amount?: unknown } | null)[] | null
  refunds?: ({ amount?: unknown; note?: string | null } | null)[] | null
}

export type RefundOrder = {
  id: string
  status?: string | null
  metadata?: Record<string, unknown> | null
  credit_lines?: (CreditLineRow | null)[] | null
  payment_collections?: ({ payments?: (PaymentRow | null)[] | null } | null)[] | null
}

export type GiftCardLedgerRow = { gift_card_id: string; kind: string; amount: unknown; reference?: string | null }

/** The `query.graph` fields the rule reads. */
export const ORDER_REFUND_FIELDS = [
  "id",
  "status",
  "metadata",
  "credit_lines.id",
  "credit_lines.amount",
  "credit_lines.reference",
  "credit_lines.reference_id",
  "credit_lines.metadata",
  "payment_collections.payments.provider_id",
  "payment_collections.payments.amount",
  // the shared card hold of a mixed cart is bigger than the shipped order's own part
  "payment_collections.payments.data",
  "payment_collections.payments.created_at",
  "payment_collections.payments.canceled_at",
  "payment_collections.payments.captures.amount",
  "payment_collections.payments.refunds.amount",
  "payment_collections.payments.refunds.note",
]

const sum = (rows: ({ amount?: unknown } | null)[] | null | undefined) =>
  (rows ?? []).reduce((total, row) => total + amountOf(row?.amount), 0)

/** The card and the cart of every redemption on the order, once each (a new order version copies the credit lines). */
const redemptionsOf = (order: RefundOrder) =>
  [
    ...new Map(
      giftCardCredits(order.credit_lines)
        .filter((line) => amountOf(line.amount) > 0)
        .map((line) => {
          const cart = line.metadata?.cart_id
          return [`${line.reference_id}|${cart}`, { card: line.reference_id ?? null, cart: typeof cart === "string" ? cart : null }]
        })
    ).values(),
  ]

const KIND_OF_PROVIDER: Record<string, OrderMoneyPart["kind"]> = {
  [STRIPE_PROVIDER_ID]: "card",
  [BANK_TRANSFER_PROVIDER_ID]: "transfer",
}

/**
 * Every part of a called-off order, `undefined` when it is not called off; empty when no money came (cash on delivery that was
 * never taken over). A part that is half done is two parts, the done one first.
 *
 * The hold of a mixed cart's PICKUP half is left out (`heldWithShippedOrder`), and `undefined` is the answer when it was all.
 * Today it always is: a mixed cart takes neither a gift card nor points.
 */
export const calledOffMoneyParts = (
  order: RefundOrder,
  business: string | null,
  ledger: readonly GiftCardLedgerRow[]
): OrderMoneyPart[] | undefined => {
  if (!isCalledOff(order, business)) return undefined
  const parts: OrderMoneyPart[] = []
  const add = (kind: OrderMoneyPart["kind"], whole: number, done: number) => {
    const back = Math.round(Math.min(Math.max(done, 0), whole))
    const rest = Math.round(whole) - back
    if (back > 0) parts.push({ kind, amount: back, done: true })
    if (rest > 0) parts.push({ kind, amount: rest, done: false })
  }

  // what the card paid in the end: a surplus that went back earlier (a negative line) is not part of the cancellation
  const paidByCard = sum(giftCardCredits(order.credit_lines))
  if (Math.round(paidByCard) > 0) {
    let left = 0
    for (const { card, cart } of redemptionsOf(order)) {
      const rows = ledger.filter((row) => card && cart && row.gift_card_id === card && row.reference === cart)
      const redeemed = -sum(rows.filter((row) => row.kind === "redeem"))
      // no redemption in the ledger: nothing proves that anything went back
      left += redeemed > 0 ? Math.max(0, redeemed - sum(rows.filter((row) => row.kind === "refund"))) : paidByCard
    }
    add("gift_card", paidByCard, paidByCard - left)
  }

  const payments = (order.payment_collections ?? [])
    .flatMap((collection) => collection?.payments ?? [])
    .filter((payment): payment is PaymentRow => !!payment)
  // what a person sent back by hand is not in the refunds
  let byHand = settledByHandAmount(order.metadata)
  const bookedByCancel = order.status === "canceled"
  const money = new Map<OrderMoneyPart["kind"], { whole: number; done: number }>()
  for (const payment of payments) {
    const captured = sum(payment.captures)
    if (!(captured > 0)) continue
    const kind = KIND_OF_PROVIDER[payment.provider_id ?? ""] ?? "other"
    const so = money.get(kind) ?? { whole: 0, done: 0 }
    so.whole += captured
    // a card refund is Stripe's money whoever booked it; another kind's booking by a cancellation moved nothing
    const wentBack =
      kind === "card" ? sum(payment.refunds) : bookedByCancel ? refundedBeforeCancel(payment.refunds, order.metadata) : refundedByPerson(payment.refunds)
    const back = Math.min(captured, wentBack)
    const handHere = Math.min(byHand, captured - back)
    byHand -= handHere
    so.done += back + handHere
    money.set(kind, so)
  }
  // a person's record of the transfer sent back (`transfer-refund-mark.ts`) speaks for the transfer part only
  const sentBack = transferRefundMarkOf(order.metadata)?.amount ?? 0
  for (const [kind, { whole, done }] of money) add(kind, whole, done + (kind === "transfer" ? sentBack : 0))

  if (!money.size) {
    // several holds: an edited order was authorized again; the last one is the one that stood
    const time = (value: PaymentRow["created_at"]) => (value ? new Date(value).getTime() : 0)
    const hold = payments
      .filter((payment) => payment.provider_id === STRIPE_PROVIDER_ID)
      .sort((a, b) => time(a.created_at) - time(b.created_at))
      .at(-1)
    if (hold && order.metadata?.[PARENT_ORDER_METADATA_KEY]) return parts.length ? parts : undefined
    if (hold) {
      const held = heldAmountOf(order, hold)
      add("card_hold", held, hold.canceled_at ? held : 0)
    }
  }

  return parts
}

/**
 * THE HOLD AS THE BANK SHOWS IT. The shipped order of a mixed cart paid together carries its own part as the payment's amount,
 * while the one intent holds both parts; releasing it releases the whole. Said whole when the release took it all
 * (`canceled_at`), or when no pickup order was ever made to carry the other part.
 */
const heldAmountOf = (order: RefundOrder, hold: PaymentRow): number => {
  const share = stripeShareFactsOf(hold.data)
  const whole = !!share && !share.joined && isSharedCardPayment(share)
  return whole && (hold.canceled_at || !order.metadata?.[PICKUP_ORDER_METADATA_KEY])
    ? amountOf(share.total)
    : amountOf(hold.amount)
}

/**
 * A MIXED CART'S CALLED-OFF PICKUP HALF WHOSE CARD MONEY IS THE SHIPPED ORDER'S. The one hold is the shipped order's, for both:
 * dropping the pickup half leaves it standing at Stripe (`cancelPayment` in `modules/stripe-capture`), though Medusa writes
 * `canceled_at`, and the money of a payment link is on the shipped order too. This order alone cannot tell what becomes of it.
 */
export const heldWithShippedOrder = (order: RefundOrder, business: string | null): boolean => {
  const payments = (order.payment_collections ?? []).flatMap((collection) => collection?.payments ?? [])
  return (
    isCalledOff(order, business) &&
    !!order.metadata?.[PARENT_ORDER_METADATA_KEY] &&
    payments.some((payment) => payment?.provider_id === STRIPE_PROVIDER_ID) &&
    !payments.some((payment) => sum(payment?.captures) > 0)
  )
}

/** The points of a redemption that went back while the order was alive, once per order version that recorded them. */
const pointsBackBefore = (all: RefundOrder["credit_lines"], redeemed: CreditLineRow): number => {
  const back = new Map(
    loyaltyCredits(all)
      .filter((line) => amountOf(line.amount) < 0 && line.reference_id === redeemed.reference_id)
      .map((line) => [String(line.metadata?.created_in_version ?? line.id), -amountOf(line.amount)])
  )
  const amount = [...back.values()].reduce((sum, one) => sum + one, 0)
  return amount ? Math.round((amount * pointsOfCredit(redeemed)) / amountOf(redeemed.amount)) : 0
}

/**
 * The points the order was paid with, back or not. A cart's points come back at once. An unreadable ledger (`null`, logged) leaves
 * the points out, and only them: the money beside them is still told. Points that went back earlier, when the order got cheaper (a
 * negative line, card b5677bad), are not told again.
 */
const pointsParts = (order: RefundOrder, reversed: ReadonlySet<string> | null): OrderRefundPart[] => {
  const lines = loyaltyCredits(order.credit_lines).filter((line) => pointsOfCredit(line) > 0)
  if (!reversed) return []
  // a new order version copies the credit lines, a cart is one redemption
  const byCart = new Map(
    lines.map((line) => [String(line.metadata?.cart_id), pointsOfCredit(line) - pointsBackBefore(order.credit_lines, line)])
  )
  return [true, false].flatMap((done) => {
    const amount = [...byCart].reduce((total, [cart, points]) => total + (reversed.has(reverseReference(cart)) === done ? points : 0), 0)
    return amount > 0 ? [{ kind: "points" as const, amount, done }] : []
  })
}

/**
 * The parts the PAGES show, the points among them: `undefined` also when the payment status they show beside them already says
 * the truth, an order whose money was TAKEN by bank card only, where "refunded" is Stripe's refund (unless a person gave it back
 * by hand). A hold that was never captured IS a part: "payment canceled" does not tell the buyer the money is free again
 * (card acf45cd3). The mail shows no such status, so it takes
 * every part of the money (above); it has no words for the points yet.
 */
export const orderRefundParts = (
  order: RefundOrder,
  business: string | null,
  ledger: readonly GiftCardLedgerRow[],
  reversed: ReadonlySet<string> | null = new Set()
): OrderRefundPart[] | undefined => {
  if (!isCalledOff(order, business)) return undefined
  const parts = [...(calledOffMoneyParts(order, business, ledger) ?? []), ...pointsParts(order, reversed)]
  // money a person sent back by hand: the payment status still reads "captured", so the parts say it
  const byHand = settledByHand(order.metadata)
  return parts.some((part) => byHand || part.kind !== "card") ? parts : undefined
}

type PartsOf<P extends OrderRefundPart> = (...given: Parameters<typeof orderRefundParts>) => P[] | undefined

/**
 * The parts of each given order, by order id; an order with nothing to say is left out. Reads the gift cards' ledger only for a
 * called-off order a card paid on, the points' only for one points paid on. When the gift cards'
 * cannot be read those orders are left out with a log line: the page then keeps its general sentence, and the order is still
 * shown. When the points' cannot be, only the points are missing. `partsOf`: the pages' parts, or every part (the mail).
 */
export const orderRefundsOf = async <P extends OrderRefundPart = OrderRefundPart>(
  container: Pick<MedusaContainer, "resolve">,
  orders: readonly { order: RefundOrder; business: string | null }[],
  partsOf: PartsOf<P> = orderRefundParts as unknown as PartsOf<P>
): Promise<Map<string, P[]>> => {
  const off = orders.filter(({ order, business }) => isCalledOff(order, business))
  const redemptions = off.flatMap(({ order }) => redemptionsOf(order))
  let ledger: GiftCardLedgerRow[] | null = []
  if (redemptions.length)
    try {
      ledger = (await container.resolve<GiftCardModuleService>(GIFT_CARD_MODULE).listGiftCardTransactions(
        {
          gift_card_id: [...new Set(redemptions.flatMap(({ card }) => card ?? []))],
          reference: [...new Set(redemptions.flatMap(({ cart }) => cart ?? []))],
          kind: ["redeem", "refund"],
        },
        { select: ["id", "gift_card_id", "kind", "amount", "reference"], take: null }
      )) as unknown as GiftCardLedgerRow[]
    } catch (error) {
      ledger = null
      const logger = container.resolve(ContainerRegistrationKeys.LOGGER) as { warn(message: string): void }
      logger.warn(`called-off orders: the gift card ledger could not be read (${(error as Error)?.name ?? "error"})`)
    }
  const reversals = off.flatMap(({ order }) => loyaltyCredits(order.credit_lines).flatMap((line) => (line.metadata?.cart_id ? reverseReference(String(line.metadata.cart_id)) : [])))
  let reversed: Set<string> | null = new Set()
  if (reversals.length)
    try {
      const rows = await container
        .resolve<LoyaltyModuleService>(LOYALTY_MODULE)
        .listLoyaltyEntries({ reference: [...new Set(reversals)] }, { select: ["id", "reference"], take: null })
      reversed = new Set(rows.flatMap((row) => row.reference ?? []))
    } catch (error) {
      reversed = null
      const logger = container.resolve(ContainerRegistrationKeys.LOGGER) as { warn(message: string): void }
      logger.warn(`called-off orders: the points ledger could not be read (${(error as Error)?.name ?? "error"})`)
    }
  const result = new Map<string, P[]>()
  for (const { order, business } of off) {
    if (ledger === null && redemptionsOf(order).length) continue
    const parts = partsOf(order, business, ledger ?? [], reversed)
    if (parts) result.set(order.id, parts)
  }
  return result
}
