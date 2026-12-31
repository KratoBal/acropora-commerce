import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"

import { requestAddressConfirmation } from "../workflows/utils/customer-address/request-confirmation"
import { settleAddress } from "../workflows/utils/customer-address/settle-address"
import { customerOrigin, logUnknownOrigin } from "../workflows/utils/customer-import/created-by-import"

/**
 * AN ACCOUNT WAS OPENED (task megerositett-cim): its address gets ONE mail, the link that confirms it. The store points of the guest record
 * under the address (card e295215d), the sign-up bonus (card dfb79916) and the welcome mail (card cdb171a9) wait for that link:
 * `settleAddress` does them, in this order, once the address is confirmed. An account whose address is confirmed at its making (a gmail
 * address signed in with Google) is settled at once.
 *
 * NOT FOR A CUSTOMER THE UNAS IMPORT MADE (K6, `customerOrigin`): the import creates the old customers through the same event, and they are no
 * new registrations: no mail, no bonus (their points come over as the K7 opening balance), and the import itself decides about an existing
 * guest. When the origin cannot be read, nothing is sent or credited either: the line it logs lets a real registration be made good by hand.
 * A guest checkout's customer record (`has_account` false) is neither settled nor mailed. Nothing here throws: a registration must not
 * fail on a mail or on points.
 */
export default async function customerCreatedAddress({ event, container }: SubscriberArgs<{ id: string }>) {
  const customerId = event.data?.id
  if (!customerId) return
  const { origin, error } = await customerOrigin(container, customerId)
  if (origin === "unknown") logUnknownOrigin(container, customerId, "address confirmation", error)
  if (origin !== "registration") return
  if ((await settleAddress(container, customerId)) !== "waiting") return
  await requestAddressConfirmation(container, customerId, { request: "sign-up" })
}

export const config: SubscriberConfig = {
  event: "customer.created",
}
