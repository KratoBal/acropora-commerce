import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { LOYALTY_MODULE } from "../../../modules/loyalty"
import type LoyaltyModuleService from "../../../modules/loyalty/service"
import { addressKnown } from "../customer-address/known-address"
import { errorText } from "../error-text"

type Container = { resolve: <T = unknown>(key: string) => T }
type Logger = { info: (message: string) => void; error: (message: string) => void }
type CustomerRow = { id: string; email?: string | null; has_account?: boolean | null; metadata?: Record<string, unknown> | null }

/** The key on a guest's metadata naming the registered customer its points went to: the OS relinks the store card on it. */
export const MERGED_INTO_METADATA_KEY = "merged_into"
/** The key the OS puts on a guest it created for a loyalty card (`acropora-os` loyalty-card-link.service). */
export const OS_CUSTOMER_NUMBER_METADATA_KEY = "acropora_customer_number"

export type GuestTransfer = { guest_id: string; points: number; repeated: boolean; marked: boolean }

export type GuestTransferOutcome =
  | { status: "no_account" }
  /** the account exists, its address is not confirmed yet: nothing moves until it is */
  | { status: "address_not_known" }
  | { status: "no_guest" }
  | { status: "moved"; transfers: GuestTransfer[] }
  | { status: "failed"; message: string }

/**
 * A REGISTRATION TAKES OVER THE GUEST RECORDS OF ITS ADDRESS (card e295215d, acrobot 64905). Balázs wants the store and the webshop
 * balance to be ONE; the store's points sit on a guest customer the OS made for the loyalty card, and Medusa makes a NEW customer
 * at registration. So ONCE THE ACCOUNT'S ADDRESS IS CONFIRMED (`settleAddress`; asked again here, so no caller can go around it)
 * every guest with the same address (in its original and lower-case form: Medusa's filter is an
 * exact match) hands its balance over (`transferPoints`, repeatable, a repeat moves nothing twice), and a guest the OS
 * made or that has points gets `merged_into` on its metadata FIRST: from then on a credit sent to the guest goes to this customer
 * (`adjustLoyalty`), and the OS relinks the card on it.
 *
 * NOT UNDER THE ACCRUAL'S MASTER SWITCH: nothing is earned here, existing points change owner. A guest checkout's record without
 * points and without the OS key is left alone. NEVER THROWS (the registration must not fail on points): a failure is logged with
 * the two customers, so it can be moved by hand.
 */
export async function transferGuestPoints(container: Container, customerId: string): Promise<GuestTransferOutcome> {
  let logger: Logger | undefined
  try {
    logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  } catch {
    logger = undefined
  }
  const customers = container.resolve<{
    retrieveCustomer: (id: string, config: { select: string[] }) => Promise<CustomerRow>
    listCustomers: (
      filters: { email: string[]; has_account: boolean },
      config: { take: number; select: string[] },
    ) => Promise<CustomerRow[]>
    updateCustomers: (id: string, data: { metadata: Record<string, unknown> }) => Promise<unknown>
  }>(Modules.CUSTOMER)

  let guests: CustomerRow[]
  try {
    const customer = await customers.retrieveCustomer(customerId, { select: ["id", "email", "has_account", "metadata"] })
    if (customer.has_account !== true) return { status: "no_account" }
    const email = customer.email?.trim()
    if (!email) return { status: "no_guest" }
    if (!(await addressKnown(container, customer))) return { status: "address_not_known" }
    guests = await customers.listCustomers(
      { email: [...new Set([email, email.toLowerCase()])], has_account: false },
      { take: 20, select: ["id", "email", "has_account", "metadata"] },
    )
  } catch (error) {
    const message = errorText(error)
    logger?.error(`Guest points of the new customer ${customerId} could not be checked: ${message}. Move them by hand if any.`)
    return { status: "failed", message }
  }
  guests = guests.filter((guest) => guest.id !== customerId && guest.has_account !== true)
  if (guests.length === 0) return { status: "no_guest" }

  const loyalty = container.resolve<LoyaltyModuleService>(LOYALTY_MODULE)
  const transfers: GuestTransfer[] = []
  for (const guest of guests) {
    const markedFor = guest.metadata?.[MERGED_INTO_METADATA_KEY]
    if (typeof markedFor === "string" && markedFor !== customerId) {
      // a guest already merged into ANOTHER customer is not taken over: a data fault to see, not to overwrite
      logger?.error(`Guest ${guest.id} is already merged into ${markedFor}; customer ${customerId} does not take it over.`)
      continue
    }
    try {
      const fromOs = typeof guest.metadata?.[OS_CUSTOMER_NUMBER_METADATA_KEY] === "string"
      const marked = fromOs || markedFor === customerId || (await loyalty.balanceOf(guest.id)) !== 0
      if (!marked) {
        transfers.push({ guest_id: guest.id, points: 0, repeated: false, marked: false })
        continue
      }
      /*
        THE MARK FIRST, THEN THE POINTS (acrobot 65098). Once `merged_into` is on the guest, a credit sent to the guest's id goes to
        this customer (`adjustLoyalty`), so nothing can land on the guest between the two steps. If the transfer below fails, the
        next credit or read for the guest sweeps the rest over (the transfer is repeatable).
      */
      if (markedFor !== customerId)
        // only this key is sent: Medusa's customer update merges it into the metadata (customer-cookie-consent.ts)
        await customers.updateCustomers(guest.id, { metadata: { [MERGED_INTO_METADATA_KEY]: customerId } })
      const moved = await loyalty.transferPoints({ from_customer_id: guest.id, to_customer_id: customerId })
      transfers.push({ guest_id: guest.id, points: moved.points, repeated: moved.repeated, marked })
      if (moved.points > 0) logger?.info(`Loyalty transfer: ${moved.points} points from guest ${guest.id} to customer ${customerId}.`)
    } catch (error) {
      const message = errorText(error)
      logger?.error(
        `Loyalty transfer from guest ${guest.id} to customer ${customerId} failed: ${message}. Move the balance by hand.`,
      )
      return { status: "failed", message }
    }
  }
  return { status: "moved", transfers }
}
