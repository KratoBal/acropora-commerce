import type { GiftCardRecall } from "../../modules/gift-card/service"
import { stripeShareFactsOf } from "../../modules/stripe-capture/share"
import type { UnderPickupLock } from "./parent-cancel"
import { STRIPE_PROVIDER_ID } from "./stripe-config"

/**
 * AN ORDER IS CANCELED ONLY ONCE ITS CAPTURED MONEY IS BACK (acrobot 25694 and
 * 25696, stage #25).
 *
 * Medusa's `cancelOrderWorkflow` refunds the captured payments in
 * `refundPaymentsStep` (core-flows 2.20.1, `payment/steps/refund-payments.js:16`),
 * and that step CATCHES a failed refund, logs it, and goes on: on stage #25 was
 * canceled with HTTP 200, Stripe refused the refund, and the customer's money
 * stayed with us, visible only in the log. That step is Medusa's, so it is not
 * changed; the cancel route is guarded before it instead:
 *
 *   1. the order must be cancelable (Medusa's own conditions, checked first, so
 *      no money moves for a cancel that would then be refused);
 *   2. a mixed cart's SHIPPED order is not canceled while its card hold still
 *      carries the pickup order's part (decision 4a, acrobot 25696): canceling
 *      it would cancel the shared intent, and the animal's money with it;
 *   3. every captured payment's outstanding amount is refunded HERE, with the
 *      module call that throws: if one fails, the cancel does not run, and the
 *      operator sees why. Medusa's own refund then finds nothing left to refund.
 *      STRIPE IS ASKED FIRST what it really took and what of that is still here (card ebd2383d), because the shop's records can be behind
 *      it both ways: a charge whose answer was lost is not booked (Medusa deletes the capture's row), and a refund made at Stripe is
 *      unknown here. The lost charge is booked and refunded like any other; what is back already is not asked for again. It has to
 *      happen HERE: after the cancel Medusa's refund workflow throws before it reaches Stripe. When Stripe does not answer, the order
 *      is not canceled. An order whose money a person already sent back BY HAND (the settled mark) is not canceled either while the
 *      card's charge stands: our refund, or the one inside Medusa's cancel, would pay the customer twice;
 *   4. an order that SOLD A GIFT CARD (card 2b58b824) takes the card back before
 *      any refund: the card is disabled, or, when something was already paid
 *      with it, the cancel is refused. Otherwise the buyer has the money and a
 *      card that still pays. The card goes first on purpose: if the refund then
 *      fails, the money is still here and the cancel can be tried again. EVERY stop after that says what happened to the card
 *      (`cardNote`), also the caller's own, when Medusa's cancel fails after this passed (card 2f06b6cb).
 *
 * Nothing here moves money on its own beyond what the cancel would have
 * refunded anyway.
 */
/** What Stripe itself says of one payment, in the currency's units. */
export type StripeMoney = {
  /** What it took for this payment; 0: nothing. */
  charged: number
  /** How much of that is still here, at most. */
  left: number
}

export type CancelPayment = {
  id: string
  /** Captured minus refunded, in the currency's units. */
  outstanding: number
  captured: number
  canceled: boolean
  data: Record<string, unknown> | null
  /** Who holds the money; the check after the cancel releases only a card's hold (`money-after-cancel.ts`). */
  provider_id?: string | null
}

export type CancelOrderFacts = {
  id: string
  status: string
  /** Fulfillments not canceled: Medusa refuses the cancel while there are any. */
  openFulfillments: number
  payments: CancelPayment[]
  /** For a mixed cart's shipped order: its pickup order's live (not canceled) payment, if any. */
  pickupPaymentLive: boolean
  /** A person recorded sending the order's money back by hand (`manual-refund-settle.ts`). */
  settledByHand?: boolean
}

export type OrderCancelOperations = {
  load(orderId: string): Promise<CancelOrderFacts | null>
  refund(paymentId: string, amount: number): Promise<void>
  /** Throws when Stripe does not answer. */
  atStripe(payment: CancelPayment): Promise<StripeMoney>
  /** Books a charge Stripe has already made; asks Stripe for nothing. */
  bookCharge(paymentId: string, amount: number): Promise<void>
  /** Writes `CANCEL_REFUNDS_NOTED_KEY` on the order. */
  markSentBackBefore(orderId: string): Promise<void>
  /** Takes back the gift card the order sold, if it sold one; it throws when that cannot be done. */
  recallGiftCard(orderId: string): Promise<GiftCardRecall>
  /** The checks run alone with the pickup completion of a mixed cart (`parent-cancel.ts`). */
  underPickupLock: UnderPickupLock
}

export type OrderCancelResult =
  | {
      action: "pass"
      refunded: { paymentId: string; amount: number }[]
      /** What the recall did to the gift card the order sold, a sentence with its leading space; none: it sold no card. */
      cardNote?: string
    }
  | { action: "refuse"; message: string }

/**
 * The note of the refund this step books. ON A BANK TRANSFER (or cash) THE BOOKING MOVES NO MONEY, so whoever asks what really
 * went back must tell it from a refund a person recorded before the cancellation (`order-refunds.ts`, `transfer-refund-mark.ts`).
 */
export const CANCEL_REFUND_NOTE = "booked by the cancellation"

/**
 * On the order, when a payment had gone back WHOLE before the cancellation: then the cancellation books nothing on it, no row
 * carries the note, and it would read like an order cancelled before the note existed, whose money is still here. The page and the
 * OS then asked for a second transfer (card 2fa085b0). With this mark every refund without the note is a person's.
 */
export const CANCEL_REFUNDS_NOTED_KEY = "acropora_cancel_refunds_noted"

export const prepareOrderCancel = (
  orderId: string,
  ops: OrderCancelOperations
): Promise<OrderCancelResult> =>
  ops.underPickupLock(orderId, (announceCancel) => prepareLocked(orderId, ops, announceCancel))

const prepareLocked = async (
  orderId: string,
  ops: OrderCancelOperations,
  announceCancel: () => Promise<void>
): Promise<OrderCancelResult> => {
  const order = await ops.load(orderId)
  // an unknown order: Medusa answers it
  if (!order) return { action: "pass", refunded: [] }

  if (order.status === "canceled" || order.status === "completed" || order.openFulfillments > 0) {
    // Medusa refuses these itself; nothing is refunded first
    return { action: "pass", refunded: [] }
  }

  const heldForPickup = order.payments.some((payment) => {
    const share = stripeShareFactsOf(payment.data)
    return !!share && !share.joined && !payment.canceled && payment.captured === 0
  })
  if (heldForPickup && order.pickupPaymentLive) {
    return {
      action: "refuse",
      message:
        "Ez a rendelés egy vegyes kosár szállított része, és a kártyás zároláson a bolti (élő állatos) rendelés része is rajta van. Előbb a bolti rendelést töröld; utána ez a rendelés is törölhető.",
    }
  }

  // what goes back, asked before anything moves
  const owed: { paymentId: string; amount: number; bookFirst?: number }[] = []
  for (const payment of order.payments.filter((candidate) => !candidate.canceled)) {
    if (payment.provider_id !== STRIPE_PROVIDER_ID) {
      if (payment.outstanding > 0) owed.push({ paymentId: payment.id, amount: payment.outstanding })
      continue
    }
    let stripe: StripeMoney
    try {
      stripe = await ops.atStripe(payment)
    } catch (error) {
      return {
        action: "refuse",
        message: `A rendelés nincs törölve: nem tudtuk megkérdezni a Stripe-tól, hogy a kártyát megterheltük-e (${(error as Error)?.message ?? error}). Pénz nem mozdult. Próbáld újra pár perc múlva.`,
      }
    }
    const lost = payment.captured === 0
    const amount = Math.min(lost ? stripe.charged : payment.outstanding, stripe.left)
    if (amount > 0) owed.push({ paymentId: payment.id, amount, ...(lost ? { bookFirst: stripe.charged } : {}) })
  }
  if (order.settledByHand && owed.length)
    return {
      action: "refuse",
      message:
        "A rendelés nincs törölve: a pénz kézi visszatérítése már rögzítve van rajta, a lemondás viszont a kártyára is visszatérítene, és a vevő kétszer kapná meg. Pénz nem mozdult.",
    }

  let recall: GiftCardRecall
  try {
    recall = await ops.recallGiftCard(orderId)
  } catch (error) {
    return {
      action: "refuse",
      message: `A rendelés nincs törölve: nem sikerült kikapcsolni a hozzá kiadott ajándékkártyát (${(error as Error)?.message ?? error}). Próbáld újra.`,
    }
  }
  if (recall.action === "spent") {
    return {
      action: "refuse",
      message: `A rendelés nincs törölve: a benne vett ajándékkártyával (…${recall.code_last4}) már fizettek ${recall.spent} Ft-ot, ezért az ára nem téríthető vissza egyben. A kártyához nem nyúltunk, pénz nem mozdult.`,
    }
  }
  const cardNote =
    recall.action !== "recalled"
      ? ""
      : recall.card_disabled
        ? " A kiadott ajándékkártya már ki van kapcsolva."
        : " A benne vett ajándékkártya már nem kerül kiadásra, a lemondást fejezd be."

  // before any refund, as the mark below: from here on the pickup order is not to be made
  try {
    await announceCancel()
  } catch (error) {
    return {
      action: "refuse",
      message: `A rendelés nincs törölve: nem sikerült jelezni a lemondást a rendelés bolti átvételes részének (${(error as Error)?.message ?? error}). Próbáld újra.${cardNote}`,
    }
  }

  // before any refund: if it cannot be written, nothing has moved and the cancel can be tried again
  if (order.payments.some((payment) => !payment.canceled && payment.captured > 0 && !(payment.outstanding > 0))) {
    try {
      await ops.markSentBackBefore(orderId)
    } catch (error) {
      return {
        action: "refuse",
        message: `A rendelés nincs törölve: nem sikerült feljegyezni, hogy a pénz korábban már visszament (${(error as Error)?.message ?? error}). Próbáld újra.${cardNote}`,
      }
    }
  }

  const refunded: { paymentId: string; amount: number }[] = []
  for (const { paymentId, amount, bookFirst } of owed) {
    try {
      if (bookFirst) await ops.bookCharge(paymentId, bookFirst)
      await ops.refund(paymentId, amount)
      refunded.push({ paymentId, amount })
    } catch (error) {
      return {
        action: "refuse",
        message: `A rendelés nincs törölve: a levont összeg visszatérítése nem sikerült (${(error as Error)?.message ?? error}).${
          refunded.length ? " Ami addig visszatérült, az visszatérült." : ""
        }${cardNote}`,
      }
    }
  }
  return { action: "pass", refunded, ...(cardNote ? { cardNote } : {}) }
}
