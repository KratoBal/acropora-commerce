import { MedusaError } from "@medusajs/framework/utils"

import {
  STRIPE_CAPTURE_PARTS_KEY,
  type StripeCaptureParts,
  stripeShareFactsOf,
} from "../../modules/stripe-capture/share"
import { smallestUnit } from "../../modules/stripe-capture/smallest-unit"
import { refuseWhileEditing } from "./order-edit-hold"
import type { OrderPaymentLock } from "./order-payment/lock"
import { DIFFERENCE_UNPAID, differenceOverpaid, refuseWhileAwaitingPayment } from "./order-payment/state"
import {
  capturePlainStripePayment,
  captureRefusalSentence,
  type PlainCaptureResult,
} from "./plain-stripe-capture"
import { errorCode, errorText } from "./error-text"
import { capturePayAtStorePayment, type PayAtStoreCaptureResult } from "./pay-at-store-capture"

/**
 * THE SHARED STRIPE PAYMENT IS CAPTURED AT "KISZÁLLÍTÁS" (Balázs, 2026-10-01
 * 06:00 UTC, variant 1; the trigger is the shop's own `out_for_delivery`
 * status, acrobot 25523 -- Medusa's shipment does NOT capture).
 *
 * One Stripe capture for both orders, each for its CURRENT amount (an item
 * dropped from either before now makes the capture smaller); each Medusa
 * payment books its own part, and the parts add up to what Stripe took. A
 * pickup item dropped AFTER this is a refund on the pickup order.
 *
 * Steps: the parts go on the shipped payment's data; its capture makes the
 * single Stripe capture (the provider, `captureShared`); then the pickup
 * payment books its part. An order edit captures EARLIER, before Medusa's
 * confirm would cancel the hold (capture-before-order-edit.ts); this one then
 * finds both parts booked and leaves them. Safe to run again: a part already booked is skipped,
 * and the provider accepts the pickup's booking only against the recorded part.
 */
export type CapturePaymentSide = {
  order_id: string
  /** The order's current total. */
  total: number
  currency_code: string
  payment: {
    id: string
    /** The authorized amount of this payment (its part of the hold). */
    amount: number
    /** What Medusa has booked as captured on it so far. */
    captured: number
    data: Record<string, unknown> | null
    /** The payment provider; the order edit's capture acts only on Stripe. */
    provider_id?: string
    /** The payment's collection; an order edit's confirm sets its amount. */
    collection_id?: string
    /** The collection's status; AWAITING only while an order edit is being confirmed. */
    collection_status?: string | null
  } | null
  /** The order itself is canceled in Medusa. */
  canceled?: boolean
  /** The order's payments are all canceled (the order was canceled before the capture). */
  payment_canceled?: boolean
  /**
   * Captured on the order's OTHER live payments: a difference paid through a
   * link (plan section 5). The payment above is then the hold, and it owes
   * the total less this.
   */
  other_captured?: number
  /** The order's metadata: its payment state (`order-payment/state.ts`) lives there. */
  metadata?: Record<string, unknown> | null
}

export type SharedCaptureOperations = {
  /** The order and, if it is a split's shipped order, its pickup order. */
  loadPair(orderId: string): Promise<{
    shipped: CapturePaymentSide
    pickup: CapturePaymentSide | null
  } | null>
  setPaymentData(paymentId: string, data: Record<string, unknown>): Promise<void>
  capture(paymentId: string, amount: number): Promise<void>
}

export type SharedCaptureResult =
  | { captured: false; reason: "not_shared" | "already_captured" }
  | { captured: true; shipped: number; pickup: number }

export const captureSharedStripePayment = async (
  orderId: string,
  ops: SharedCaptureOperations
): Promise<SharedCaptureResult> => {
  const pair = await ops.loadPair(orderId)
  const shipped = pair?.shipped
  const share = stripeShareFactsOf(shipped?.payment?.data)

  // Not a shared Stripe payment (another provider, a single cart, the pickup
  // order itself): nothing to do here.
  if (!pair || !shipped?.payment || !share || share.joined) {
    return { captured: false, reason: "not_shared" }
  }

  const pickup = pair.pickup
  /*
    A PICKUP ORDER CANCELED BEFORE THE CAPTURE (acrobot 25694, stage #28/#29: the
    animal's order canceled, then Kiszállítás refused with "no pickup order
    payment", the hold stuck). Its payment is canceled, so its part is 0: only
    the shipped part is captured, and Stripe releases the rest.
  */
  const pickupPayment = pickup?.payment ?? null
  if (!pickup || (!pickupPayment && !pickup.payment_canceled)) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `The shared card payment of order ${orderId} has no pickup order payment`
    )
  }
  // an order edit's confirm is moving one of the two collections: retry, take nothing
  refuseWhileEditing([shipped, pickup])

  /*
    WHAT THE SHIPPED PART OF THE HOLD OWES: the order's total, less a
    difference already paid through a link (plan section 5; an item added to
    the shipped order after the order, card c46502c8). More than its part of
    the hold is an UNPAID difference: Kiszállítás waits, as for a plain order.
    The pickup order's part is its total, never more than its part of the hold
    (an edit over it is refused).
  */
  const shippedOwed = shipped.total - (shipped.other_captured ?? 0)
  // more paid as a difference than the order costs: a refund, named (card 04b6010e)
  if (shippedOwed < 0) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      differenceOverpaid(shipped.other_captured ?? 0, shipped.total)
    )
  }
  if (shippedOwed > shipped.payment.amount) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, DIFFERENCE_UNPAID)
  }
  const shippedAmount = shippedOwed
  const pickupAmount = pickupPayment ? Math.min(pickup.total, pickupPayment.amount) : 0

  if (!(shippedAmount > 0)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `Order ${orderId} has nothing to capture`
    )
  }

  const booked = (side: CapturePaymentSide, amount: number) =>
    !side.payment || side.payment.captured === amount
  const partial = (side: CapturePaymentSide, amount: number) =>
    !!side.payment && side.payment.captured > 0 && side.payment.captured !== amount

  // Captured earlier, when an order edit was confirmed (capture-before-order-edit):
  // the hold is gone, so an item dropped since then is a refund, not a capture.
  if (
    shipped.payment.captured > 0 &&
    (pickupPayment?.captured ?? 0) > 0 &&
    (partial(shipped, shippedAmount) || partial(pickup, pickupAmount))
  ) {
    return { captured: false, reason: "already_captured" }
  }

  if (partial(shipped, shippedAmount) || partial(pickup, pickupAmount)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `The shared card payment of order ${orderId} is partly booked for other amounts; it needs a look`
    )
  }

  /*
    THE LINK PAYS BOTH ORDERS (test shop, #22: the sentence named this order's 17300, the link asked 25800). Said only when the pickup
    order still owes something. The sum only when it is certain: nothing booked on either part, no difference paid on the pickup order,
    and its total within the hold; the link asks each order's total less what was paid.
  */
  const sumIsCertain =
    shipped.payment.captured === 0 &&
    pickupPayment?.captured === 0 &&
    !pickup.other_captured &&
    pickupAmount === pickup.total
  const linkNote =
    pickupAmount > 0
      ? `A fizetési link a kosár mindkét rendelését együtt fizeti${sumIsCertain ? ` (${shippedAmount + pickupAmount} Ft)` : ""}.`
      : undefined

  /*
    A REFUSED CAPTURE SAYS WHAT THE PLAIN CARD ORDER'S SAYS (test shop, 2026-12-29: the provider's English words reached the
    operator alone). The amount named is the part of the order being captured, not the whole shared payment (acrobot
    85493), although Stripe takes the two parts in one capture.
  */
  const captureOrSay = async (paymentId: string, amount: number) => {
    try {
      await ops.capture(paymentId, amount)
    } catch (error) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        captureRefusalSentence({
          owed: amount,
          reason: errorText(error),
          code: errorCode(error),
          paymentIntentId: typeof shipped.payment?.data?.id === "string" ? shipped.payment.data.id : null,
          linkNote,
        })
      )
    }
  }

  if (!booked(shipped, shippedAmount)) {
    const parts: StripeCaptureParts = {
      total: 0,
      parts: {
        [shipped.payment.id]: smallestUnit(shippedAmount, shipped.currency_code),
        ...(pickupPayment && pickupAmount > 0
          ? { [pickupPayment.id]: smallestUnit(pickupAmount, pickup.currency_code) }
          : {}),
      },
    }
    parts.total = Object.values(parts.parts).reduce((sum, part) => sum + part, 0)

    await ops.setPaymentData(shipped.payment.id, {
      ...(shipped.payment.data ?? {}),
      [STRIPE_CAPTURE_PARTS_KEY]: parts,
    })
    await captureOrSay(shipped.payment.id, shippedAmount)
  }

  if (pickupPayment && pickupAmount > 0 && !booked(pickup, pickupAmount)) {
    await captureOrSay(pickupPayment.id, pickupAmount)
  }

  return { captured: true, shipped: shippedAmount, pickup: pickupAmount }
}

/**
 * THE ORDER WAS CALLED OFF WHILE THIS STEP WAITED FOR THE LOCK (card ebd2383d). Its payments are canceled then, so the capture would find
 * no card payment, pass it like cash on delivery, and send a canceled order on its way.
 */
const refuseCanceled = (order: CapturePaymentSide | undefined) => {
  if (order?.canceled)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "A rendelést időközben lemondták, ezért nem léptethető tovább. Ez a lépés nem vont le pénzt. Frissítsd az oldalt."
    )
}

/** The status whose transition captures the shared payment: the shop's "Kiszállítás". */
export const CAPTURE_ON_STATUS = "out_for_delivery"
/** The status whose transition captures a plain card order that never went out: "Megrendelés lezárva". */
export const CLOSE_STATUS = "closed"

/**
 * A CARD ORDER IS NOT CLOSED WITH A HOLD STILL OPEN (task commerce-kartya-lezaras-rogzites-20261125, card d4a1d99d; acrobot 61110).
 * Measured on the test shop 2026-11-25: a plain Stripe card order went Készletezés -> Átvehető -> Megrendelés lezárva (the only way to
 * "closed" that skips Kiszállítás; the status table lets nothing else reach it) and ended "lezárva" with its card hold UNCAPTURED, the
 * customer's money neither taken nor released for days. So the transition to `closed` makes the plain card order's capture too, BEFORE
 * the status changes, and a refused capture (an expired hold, a refused card) stops the close and says why.
 *
 * ONLY THE PLAIN CARD ORDER (`capturePlainStripePayment`): it passes, taking nothing, for every other payment (cash on delivery, pay at the
 * store, transfer), for a payment already captured (every order that went out through Kiszállítás), and for a mixed cart's share (that one is
 * captured with the shipped order's Kiszállítás, and a pickup order closed before that must not capture alone). The shared path and its
 * "waiting for payment" refusal are NOT run for `closed`: they are Kiszállítás's, and closing must not start refusing what it never did.
 *
 * The transition's part: `out_for_delivery` captures the shared or plain payment (`CAPTURE_ON_STATUS`), `closed` the plain card order's
 * (above), every other status passes.
 *
 * THE TRANSITION RULES ARE ASKED FIRST (`assertAllowed`). The capture runs
 * before the status step, and a capture is not undone when a later step fails:
 * without this, a refused Kiszállítás (an order still in Feldolgozásra vár)
 * took the money and then kept the old status.
 *
 * AN ORDER WAITING FOR PAYMENT DOES NOT GO OUT (the lejáró zárolás plan, 2.1):
 * after "Csúszik a szállítás" its card hold is released, so no capture finds a
 * live card payment and the order would pass like cash on delivery. Its
 * payment state is asked before any capture.
 */
export const captureOnTransition = async (
  input: { order_id: string; to: string },
  ops: SharedCaptureOperations,
  assertAllowed: () => Promise<void>
): Promise<SharedCaptureResult | PlainCaptureResult | PayAtStoreCaptureResult | null> => {
  if (input.to === CLOSE_STATUS) {
    // the rules first, like Kiszállítás: a refused close must take no money
    await assertAllowed()
    refuseCanceled((await ops.loadPair(input.order_id))?.shipped)
    const card = await capturePlainStripePayment(input.order_id, ops)
    if (card.captured || card.reason !== "not_card") return card
    // not a card: the pay-at-store payment is booked as taken at the counter (B4); any other provider keeps the card's answer
    const store = await capturePayAtStorePayment(input.order_id, ops)
    return !store.captured && store.reason === "not_pay_at_store" ? card : store
  }
  if (input.to !== CAPTURE_ON_STATUS) return null
  await assertAllowed()
  const order = (await ops.loadPair(input.order_id))?.shipped
  refuseCanceled(order)
  refuseWhileAwaitingPayment(order?.metadata)
  const shared = await captureSharedStripePayment(input.order_id, ops)
  // not a mixed cart's shared payment: the order's own card payment (C2)
  if (!shared.captured && shared.reason === "not_shared") {
    return capturePlainStripePayment(input.order_id, ops)
  }
  return shared
}

/**
 * THE CAPTURE UNDER THE ORDER'S PAYMENT LOCK (card efcd5add): Kiszállítás and the close take money, so they take the lock the switch
 * to bank transfer and the hold's release take (`order-payment/lock.ts`), and run one at a time with them on the order. Any other
 * status takes no money and no lock.
 */
export const captureOnTransitionUnderLock = (
  input: { order_id: string; to: string },
  ops: SharedCaptureOperations,
  assertAllowed: () => Promise<void>,
  lock: OrderPaymentLock
): Promise<SharedCaptureResult | PlainCaptureResult | PayAtStoreCaptureResult | null> =>
  input.to === CAPTURE_ON_STATUS || input.to === CLOSE_STATUS
    ? lock(input.order_id, () => captureOnTransition(input, ops, assertAllowed))
    : captureOnTransition(input, ops, assertAllowed)
