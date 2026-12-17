import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"

import { notifyPaymentSucceeded } from "../workflows/utils/webshop-mail/payment-succeeded-mail"

/**
 * The "Sikeres fizetés" mail (card cdb171a9). `payment.captured` is emitted by Medusa's `capturePaymentWorkflow` (core-flows 2.24, data `{ id }`), the path the
 * card's capture at the parcel's making up and the transfer receipt both take. All the decisions (card or transfer, a transfer paid in parts, the
 * switches) are in `notifyPaymentSucceeded`; it never throws.
 */
export default async function paymentSucceededMail({ event, container }: SubscriberArgs<{ id: string }>) {
  const paymentId = event.data?.id
  if (!paymentId) return
  await notifyPaymentSucceeded(container, paymentId)
}

export const config: SubscriberConfig = {
  event: "payment.captured",
}
