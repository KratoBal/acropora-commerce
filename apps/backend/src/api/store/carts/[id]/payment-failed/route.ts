import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import {
  cartOperations,
  deliverPaymentFailed,
  preparePaymentFailed,
  stripeReaderOf,
} from "../../../../../workflows/utils/webshop-mail/payment-failed-mail"

/**
 * POST /store/carts/:id/payment-failed
 *
 * THE CARD WAS REFUSED AT THE CHECKOUT (card cdb171a9; Balázs's UNAS text 8): the storefront reports it, and the shop mails the customer the
 * way back to the cart. The request carries nothing but the cart id and is NOT believed: the cart's PaymentIntent is read from Stripe, and a mail
 * goes only when Stripe itself recorded the failed attempt (`preparePaymentFailed`).
 *
 * THE DECISION IS AWAITED, THE DELIVERY IS NOT. The storefront drops the cart's payment sessions right after this call (the shared payment's
 * rejoin cancels its intent), so the cart and Stripe are read BEFORE the answer; the OS and the mail provider are slow and may be down, and the
 * customer is reading the card form's own error, so the mail is not waited for. The answer is the same `{ ok: true }` whatever happened: nothing
 * tells a caller whether a mail went. Never throws; rate-limited per cart (`attempt-limits.ts`).
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const reader = stripeReaderOf()
  if (reader) {
    try {
      const prepared = await preparePaymentFailed(req.params.id, { ...cartOperations(req.scope), readIntent: reader })
      if (prepared.action === "send") void deliverPaymentFailed(req.scope, req.params.id, prepared.mail).catch(() => undefined)
    } catch {
      // the customer's checkout does not depend on this mail
    }
  }
  res.json({ ok: true })
}
