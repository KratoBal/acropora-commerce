import { MedusaError } from "@medusajs/framework/utils"

import type { CancelOrderFacts, CancelPayment } from "./order-cancel-guard"
import { STRIPE_PROVIDER_ID } from "./stripe-config"

/**
 * IS ANY OF THE CUSTOMER'S MONEY STILL HERE AFTER MEDUSA CANCELED THE ORDER? (card ebd2383d)
 *
 * MEASURED ON THE TEST SHOP 2026-12-29: of 284 orders called off at the moment their card was being captured, 11 ended canceled with the
 * money kept and nothing anywhere said so. Medusa's cancel CATCHES a failed refund and a failed release of the hold, logs it, and
 * cancels the order all the same. The order's payment lock (`order-payment/lock.ts`) now keeps a capture and a call-off apart, which
 * closes the measured cause; this check is for whatever else makes one of those two calls fail.
 *
 * It reads the order again, under the same lock, and:
 *   - captured and not refunded: asks for the refund once more, with the call that throws. When it is refused, Stripe is asked whether the
 *     whole charge is back already (the refund went through and its answer was lost). What did not go back is WRITTEN ON THE ORDER (the
 *     mark the unsuccessful close already leaves, `unsuccessful_close_credits_given_back`), so the OS shows "Kézi visszatérítés kell" with
 *     the amount until somebody settles it;
 *   - a card hold neither captured nor released: asks for the release once more. When that is refused too, Stripe is asked whether the card
 *     WAS charged (the charge went through and its answer was lost, so the shop has no record of it): then the charge is booked, without
 *     another call to Stripe, and refunded like any other. Only when Stripe does not answer either does it stop with an error: a second
 *     press asks again.
 *
 * A check that cannot read the order is an error too: "we do not know" is not "nothing is left".
 *
 * MONEY MOVES BY ITSELF ONLY RIGHT AFTER OUR OWN CANCEL (`just_canceled`). On an order canceled BEFORE, a person may have sent the money
 * back since, by bank transfer for example, which the shop cannot see: a refund to the card would pay the customer twice. There the check
 * only writes down what the shop still shows as kept, unless that is written already.
 */
export type CancelMoment = "just_canceled" | "canceled_before"
export type MoneyAfterCancelOperations = {
  load(orderId: string): Promise<CancelOrderFacts | null>
  refund(paymentId: string, amount: number): Promise<void>
  /** Releases a payment's hold; throws when the provider refuses. */
  releaseHold(paymentId: string): Promise<void>
  /** What Stripe itself says it took for this payment, in the currency's units; 0: nothing. Throws when Stripe does not answer. */
  chargedAtStripe(payment: CancelPayment): Promise<number>
  /** Books a charge Stripe has already made; asks Stripe for nothing. */
  bookCharge(paymentId: string, amount: number): Promise<void>
  /** Stripe says the payment's whole charge is back at the customer. Throws when Stripe does not answer. */
  backAtStripe(payment: CancelPayment): Promise<boolean>
  /** Writes on the order how much captured money stayed; an order that already names an amount (settled or not) keeps it. */
  markMoneyLeft(orderId: string, amount: number): Promise<void>
  logError(message: string): void
}

const text = (error: unknown) => String((error as { message?: unknown } | null | undefined)?.message ?? error)
const intentOf = (payment: CancelPayment) => (typeof payment.data?.id === "string" ? payment.data.id : payment.id)

/** How much captured money is still here; right after the cancel, after one more try to send it back. */
export const settleMoneyAfterCancel = async (
  orderId: string,
  ops: MoneyAfterCancelOperations,
  moment: CancelMoment
): Promise<{ left: number }> => {
  const stopped = (sentence: string) => {
    ops.logError(`Order ${orderId} is canceled, but its money needs a person: ${sentence}`)
    return new MedusaError(MedusaError.Types.NOT_ALLOWED, `A rendelés le van mondva a webshopban, de ${sentence}`)
  }

  let facts: CancelOrderFacts | null
  try {
    facts = await ops.load(orderId)
  } catch (error) {
    throw stopped(`nem sikerült ellenőrizni, hogy a vevő pénze visszament-e (${text(error)}). Nézd meg a fizetését a Stripe-ban.`)
  }
  const live = (facts?.payments ?? []).filter((payment) => !payment.canceled)

  const owed = live.filter((payment) => payment.outstanding > 0).map((payment) => ({ payment, amount: payment.outstanding }))
  const unknown: string[] = []
  for (const payment of live.filter((candidate) => candidate.captured === 0 && candidate.provider_id === STRIPE_PROVIDER_ID)) {
    try {
      await ops.releaseHold(payment.id)
    } catch (refused) {
      try {
        const charged = await ops.chargedAtStripe(payment)
        ops.logError(`Order ${orderId} is canceled, but the hold ${intentOf(payment)} was not released (${text(refused)}); Stripe took ${charged}`)
        if (charged > 0) {
          await ops.bookCharge(payment.id, charged)
          owed.push({ payment, amount: charged })
        }
      } catch (error) {
        unknown.push(`${intentOf(payment)}: ${text(error)}`)
      }
    }
  }

  let left = 0
  for (const { payment, amount } of owed) {
    let refused = "it was canceled before, so no refund was asked for"
    if (moment === "just_canceled") {
      try {
        await ops.refund(payment.id, amount)
        continue
      } catch (error) {
        refused = text(error)
      }
    }
    // Stripe silent: not known to be back, so a person is asked
    const back = payment.provider_id === STRIPE_PROVIDER_ID && (await ops.backAtStripe(payment).catch(() => false))
    if (!back) left += amount
    ops.logError(
      `Order ${orderId} is canceled, but ${amount} on payment ${intentOf(payment)} ${back ? "is refunded only at Stripe, not in the shop's records" : "was NOT refunded"}: ${refused}`
    )
  }
  if (left > 0) {
    try {
      await ops.markMoneyLeft(orderId, left)
    } catch (error) {
      throw stopped(`${left} Ft nem ment vissza a vevőnek, és ezt a rendelésre sem sikerült felírni (${text(error)}). Térítsd vissza kézzel.`)
    }
  }

  if (unknown.length)
    throw stopped(
      `nem tudjuk, hogy a kártyát megterheltük-e (${unknown.join("; ")}). Próbáld újra pár perc múlva; ha akkor sem megy, nézd meg a fizetést a Stripe-ban.`
    )

  return { left }
}
