import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { grantLoyaltyBonuses } from "../loyalty/grant-bonuses"
import { transferGuestPoints } from "../loyalty/transfer-guest-points"
import { notifyCustomerRegistered } from "../webshop-mail/account-mails"
import {
  VERIFIED_EMAIL_METADATA_KEY,
  addressConfirmed,
  addressKnown,
  addressMarked,
  addressOf,
  importedCustomer,
  type AddressRow,
} from "./known-address"

/** On the customer's metadata: the address whose waiting steps have all been done. Server-written, like the mark. */
export const ADDRESS_SETTLED_METADATA_KEY = "acropora_address_settled"

type CustomerRow = AddressRow & { has_account?: boolean | null; addresses?: { id: string }[] | null }
type CustomerService = {
  retrieveCustomer: (id: string, config: { select: string[]; relations?: string[] }) => Promise<CustomerRow>
  updateCustomers: (id: string, data: Record<string, unknown>) => Promise<unknown>
  deleteCustomerAddresses: (ids: string[]) => Promise<unknown>
}
const customersOf = (container: MedusaContainer) => container.resolve(Modules.CUSTOMER) as unknown as CustomerService

const read = (container: MedusaContainer, id: string) =>
  customersOf(container).retrieveCustomer(id, { select: ["id", "email", "has_account", "metadata"], relations: ["addresses"] })

const loggerOf = (container: MedusaContainer): Pick<Logger, "info" | "error"> | null => {
  try {
    return container.resolve(ContainerRegistrationKeys.LOGGER) as Logger
  } catch {
    return null
  }
}

export type SettleResult = "settled" | "already" | "waiting" | "unfinished"

/**
 * WHAT WAITED FOR THE ADDRESS, in order: the points of the guest records under it, the sign-up bonus (and the newsletter's, when that was
 * confirmed), the welcome mail with the points really credited. Each can be repeated without doing anything twice, so an interrupted run
 * is simply run again: until `acropora_address_settled` names the address, the next sign-in or visit of the account page calls this.
 * A failed step leaves the key unwritten. A customer the import brought over is only marked settled: its points and mails are the import's,
 * not a sign-up's. Never throws.
 */
export const settleAddress = async (container: MedusaContainer, customerId: string): Promise<SettleResult> => {
  try {
    const customer = await read(container, customerId)
    if (customer.has_account !== true || !(await addressKnown(container, customer))) return "waiting"
    const address = addressOf(customer)
    if (customer.metadata?.[ADDRESS_SETTLED_METADATA_KEY] === address) return "already"

    if (!importedCustomer(customer)) {
      const moved = await transferGuestPoints(container, customerId)
      if (moved.status === "failed") return "unfinished"
      const { signup, newsletter } = await grantLoyaltyBonuses(container, customerId)
      if (signup.status === "failed" || newsletter.status === "failed") return "unfinished"
      // one per account whatever happens here again (its key is the account's id), so a repeat that credits nothing sends nothing new
      await notifyCustomerRegistered(container, {
        customer_id: customerId,
        loyalty_points: signup.status === "credited" ? signup.points : null,
      })
    }
    await customersOf(container).updateCustomers(customerId, { metadata: { [ADDRESS_SETTLED_METADATA_KEY]: address } })
    return "settled"
  } catch (error) {
    loggerOf(container)?.error(
      `Customer ${customerId}: what waited for the confirmed address is not finished (${(error as Error)?.name ?? "error"}); the next visit of the account runs it again.`
    )
    return "unfinished"
  }
}

/**
 * THE OWNER HAS CONFIRMED THE ADDRESS: the mark, then what waited for it.
 *
 * `takesOver`: the confirmation came through the ADDRESS and not through the account's password (a reset by mail, a Google sign-in). If
 * nobody had confirmed the address before, the profile (the names, the phone, the company, the saved addresses) is removed BEFORE the
 * mark: an order goes only to an address the owner gave, who types it once more. Never for a customer the import brought over: their data is our own record, and a
 * reset is their ordinary first sign-in.
 *
 * Throws when the customer cannot be read or written: the caller must not take a failed write for a confirmation.
 */
export const confirmAddress = async (
  container: MedusaContainer,
  customerId: string,
  options: { takesOver: boolean }
): Promise<SettleResult> => {
  const customers = customersOf(container)
  const customer = await read(container, customerId)
  const address = addressOf(customer)
  if (!address || customer.has_account !== true) return "waiting"
  if (!addressMarked(customer)) {
    if (options.takesOver && !importedCustomer(customer) && !(await addressConfirmed(container, customer))) {
      const saved = (customer.addresses ?? []).map(({ id }) => id)
      if (saved.length) await customers.deleteCustomerAddresses(saved)
      await customers.updateCustomers(customerId, { first_name: null, last_name: null, phone: null, company_name: null })
      loggerOf(container)?.info(`Customer ${customerId}: the address was confirmed by its owner, the earlier profile was removed.`)
    }
    await customers.updateCustomers(customerId, { metadata: { [VERIFIED_EMAIL_METADATA_KEY]: address } })
  }
  return settleAddress(container, customerId)
}
