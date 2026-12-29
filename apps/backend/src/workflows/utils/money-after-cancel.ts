import { MedusaError } from "@medusajs/framework/utils"

import type { CancelOrderFacts, CancelPayment, StripeMoney } from "./order-cancel-guard"
import { STRIPE_PROVIDER_ID } from "./stripe-config"

/**
 * IS ANY OF THE CUSTOMER'S MONEY STILL HERE AFTER THE ORDER WAS CANCELED? (card ebd2383d)
 *
 * MEASURED ON THE TEST SHOP 2026-12-29: of 284 orders called off at the moment their card was being captured, 11 ended canceled with the
 * money kept and nothing anywhere said so. The order's payment lock (`order-payment/lock.ts`) now keeps a capture and a call-off apart, and
 * the guard sends every captured forint back BEFORE the cancel (`order-cancel-guard.ts`). This is the check behind them.
 *
 * IT READS AND WRITES DOWN, IT MOVES NO MONEY (acrobot 85451). It could not refund through Medusa: `refundPaymentWorkflow` throws on a
 * canceled order before it reaches the provider (barracuda, measured on 2.24.2). And it must not: on an order canceled earlier a person may
 * have sent the money back since, by bank transfer for example, and a refund to the card would pay the customer twice.
 *
 * What the shop shows as kept is compared with what Stripe still has (a refund made at Stripe is unknown to the shop), and what is left is
 * WRITTEN ON THE ORDER with the mark the unsuccessful close already leaves (`unsuccessful_close_credits_given_back`): the OS shows "Kézi
 * visszatérítés kell" with the amount until somebody settles it. A charge the shop has no record of (its answer was lost) is booked first,
 * without a call to Stripe, or the OS could not show it.
 */
export type MoneyAfterCancelOperations = {
  load(orderId: string): Promise<CancelOrderFacts | null>
  atStripe(payment: CancelPayment): Promise<StripeMoney>
  bookCharge(paymentId: string, amount: number): Promise<void>
  /** Writes on the order how much captured money stayed; an order that already names an amount (settled or not) keeps it. */
  markMoneyLeft(orderId: string, amount: number): Promise<void>
  logError(message: string): void
}

const text = (error: unknown) => String((error as { message?: unknown } | null | undefined)?.message ?? error)
const intentOf = (payment: CancelPayment) => (typeof payment.data?.id === "string" ? payment.data.id : payment.id)

/** How much captured money is still here; it is on the order when this returns. */
export const noteMoneyAfterCancel = async (orderId: string, ops: MoneyAfterCancelOperations): Promise<{ left: number }> => {
  const stopped = (sentence: string) => {
    ops.logError(`Order ${orderId} is canceled, but its money needs a person: ${sentence}`)
    return new MedusaError(MedusaError.Types.NOT_ALLOWED, `A rendelés le van mondva a webshopban, de ${sentence}`)
  }

  let facts: CancelOrderFacts | null
  try {
    facts = await ops.load(orderId)
  } catch (error) {
    throw stopped(`nem sikerült ellenőrizni, hogy a vevő pénze visszament-e (${text(error)}). Próbáld újra pár perc múlva.`)
  }

  let left = 0
  for (const payment of (facts?.payments ?? []).filter((candidate) => !candidate.canceled)) {
    const card = payment.provider_id === STRIPE_PROVIDER_ID
    if (payment.captured > 0) {
      if (!(payment.outstanding > 0)) continue
      // Stripe silent: not known to be back, so a person is asked
      const there = card ? await ops.atStripe(payment).catch(() => null) : null
      left += there ? Math.min(payment.outstanding, there.left) : payment.outstanding
      continue
    }
    if (!card) continue
    try {
      const { charged, left: kept } = await ops.atStripe(payment)
      if (kept > 0) {
        await ops.bookCharge(payment.id, charged)
        left += kept
      }
      ops.logError(`Order ${orderId} is canceled, but the hold ${intentOf(payment)} was not released; Stripe took ${charged}, ${kept} of it is still here`)
    } catch (error) {
      throw stopped(
        `nem tudjuk, hogy a kártyát megterheltük-e (${intentOf(payment)}: ${text(error)}). Próbáld újra pár perc múlva; ha akkor sem megy, nézd meg a fizetést a Stripe-ban.`
      )
    }
  }

  if (left > 0) {
    ops.logError(`Order ${orderId} is canceled, but ${left} was NOT refunded`)
    try {
      await ops.markMoneyLeft(orderId, left)
    } catch (error) {
      throw stopped(`${left} Ft nem ment vissza a vevőnek, és ezt a rendelésre sem sikerült felírni (${text(error)}). Térítsd vissza kézzel.`)
    }
  }
  return { left }
}
