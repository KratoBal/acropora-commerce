import { randomUUID } from "node:crypto"

import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { createRateLimiter } from "../../../api/store/newsletter-subscriptions/rate-limit"
import { notifyAddressConfirm } from "../webshop-mail/account-mails"
import { addressConfirmed, addressOf, type AddressRow } from "./known-address"

const DAY = 24 * 60 * 60_000

/**
 * THREE CONFIRMATION MAILS TO ONE ADDRESS IN A DAY, the sign-up's own included. Counted by the ADDRESS and not by the account, so deleting
 * the account and opening it again does not start a new allowance: the mail goes to somebody who may never have asked for it.
 */
export const ADDRESS_MAILS_PER_DAY = 3
const mailsPerAddress = createRateLimiter({ name: "addressConfirmPerAddress", max: ADDRESS_MAILS_PER_DAY, windowMs: DAY })

export type ConfirmationRequest = "sent" | "confirmed" | "too_many" | "unavailable"

/**
 * Sends the confirmation mail when the account still needs it. `request`: what makes this asking one of its own (the sign-up's is fixed, so
 * its event arriving twice is one mail). A mail that waits in the outbox counts as sent: it goes. One that could not even be queued gives
 * its try back. Never throws.
 */
export const requestAddressConfirmation = async (
  container: MedusaContainer,
  customerId: string,
  options: { request?: string; env?: NodeJS.ProcessEnv } = {}
): Promise<ConfirmationRequest> => {
  try {
    const customers = container.resolve(Modules.CUSTOMER) as unknown as {
      retrieveCustomer: (id: string, config: { select: string[] }) => Promise<AddressRow & { has_account?: boolean | null }>
    }
    const customer = await customers.retrieveCustomer(customerId, { select: ["id", "email", "has_account", "metadata"] })
    const address = addressOf(customer)
    if (customer.has_account !== true || !address) return "unavailable"
    if (await addressConfirmed(container, customer)) return "confirmed"
    const take = await mailsPerAddress.take(address)
    if (!take.allowed) return "too_many"
    const result = await notifyAddressConfirm(
      container,
      { customer_id: customerId, request: options.request ?? randomUUID() },
      options.env ?? process.env
    )
    if (result.sent || result.reason === "queued") return "sent"
    await take.giveBack()
    return "unavailable"
  } catch {
    return "unavailable"
  }
}
