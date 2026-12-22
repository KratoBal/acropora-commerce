import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"

import { customerOrigin, logUnknownOrigin } from "../workflows/utils/customer-import/created-by-import"
import { transferGuestPoints } from "../workflows/utils/loyalty/transfer-guest-points"

/**
 * A REGISTRATION TAKES OVER THE STORE POINTS of the guest record with its address (card e295215d): the OS keeps a store customer's
 * loyalty card on a guest, and Medusa makes a new customer at registration. The function never throws, so a failing ledger cannot
 * fail the registration; it logs what to move by hand.
 *
 * SAFE ONLY WHILE A CUSTOMER WITH AN ACCOUNT EXISTS AFTER THE ADDRESS IS CONFIRMED (barracuda, #925): the storefront registration
 * (`apps/storefront/src/lib/data/customer.ts`) creates it only after the `verification_required` step. If an account could ever be
 * made without that (an admin-created account, a switch that skips the confirmation), a stranger registering with someone else's
 * address would take that guest's points: gate this transfer on the confirmation first.
 */
export default async function customerCreatedLoyaltyTransfer({ event, container }: SubscriberArgs<{ id: string }>) {
  const customerId = event.data?.id
  if (!customerId) return
  // a customer the UNAS import made is no registration (K6): the import itself decides about an existing guest (it promotes it)
  const { origin, error } = await customerOrigin(container, customerId)
  if (origin === "unknown") logUnknownOrigin(container, customerId, "guest points transfer", error)
  if (origin !== "registration") return
  await transferGuestPoints(container, customerId)
}

export const config: SubscriberConfig = {
  event: "customer.created",
}
