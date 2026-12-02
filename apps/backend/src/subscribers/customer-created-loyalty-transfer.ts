import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"

import { transferGuestPoints } from "../workflows/utils/loyalty/transfer-guest-points"

/**
 * A REGISTRATION TAKES OVER THE STORE POINTS of the guest record with its address (card e295215d): the OS keeps a store customer's
 * loyalty card on a guest, and Medusa makes a new customer at registration. The function never throws, so a failing ledger cannot
 * fail the registration; it logs what to move by hand.
 */
export default async function customerCreatedLoyaltyTransfer({ event, container }: SubscriberArgs<{ id: string }>) {
  const customerId = event.data?.id
  if (!customerId) return
  await transferGuestPoints(container, customerId)
}

export const config: SubscriberConfig = {
  event: "customer.created",
}
