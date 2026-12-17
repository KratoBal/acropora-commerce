import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { deliverShopMail } from "./deliver"
import { refundMailOperations } from "./operations"
import { webshopMailRenderer } from "./os-mail-render"
import { type PaymentSucceededSkip, preparePaymentSucceededMail } from "./prepare"
import { operationsOrSkip } from "./send"

/**
 * THE "SIKERES FIZETÉS" MAIL (card cdb171a9; Balázs 2026-12-17): a payment that really reached us. Triggered by Medusa's `payment.captured`
 * (`subscribers/payment-succeeded-mail.ts`), which every capture of ours emits: the card's at the parcel's making up, a transfer's when
 * the receipt is booked. OS-rendered only (no built-in text, like the newsletter and password reset mails), so it needs the renderer switch.
 * NEVER throws: the money is captured either way, a mail that cannot go is a result and a log line (the payment id, no address).
 */
export type PaymentSucceededResult =
  | { sent: true }
  | { sent: false; reason: "mail_off" | "os_renderer_off" | PaymentSucceededSkip | "queued" | "event_off" | "failed" }

export const notifyPaymentSucceeded = async (
  container: MedusaContainer,
  paymentId: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<PaymentSucceededResult> => {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  try {
    if (!operationsOrSkip(env)) return { sent: false, reason: "mail_off" }
    if (webshopMailRenderer(env) !== "os") return { sent: false, reason: "os_renderer_off" }
    const result = await preparePaymentSucceededMail(paymentId, refundMailOperations(container))
    if (result.action === "skip") return { sent: false, reason: result.reason }
    const delivery = await deliverShopMail(container, result.mail, env)
    if (delivery.sent) return { sent: true }
    return { sent: false, reason: "skipped" in delivery ? "event_off" : "queued" }
  } catch (error) {
    logger.warn(`payment ${paymentId}: the payment succeeded mail was not sent (${(error as Error)?.name ?? "error"})`)
    return { sent: false, reason: "failed" }
  }
}
