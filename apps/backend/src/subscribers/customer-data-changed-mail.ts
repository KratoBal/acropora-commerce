import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { notifyCustomerUpdated } from "../workflows/utils/webshop-mail/account-mails"

/**
 * THE CUSTOMER'S DATA CHANGED (card cdb171a9; Balázs's UNAS text 2). The profile is `customer.updated`; an address is the customer module's own
 * address event, whose payload is the ADDRESS id (`customer-address.*`), so the customer is looked up from it. Whether a change is worth a mail
 * is `notifyCustomerUpdated`'s question (a hash of what the mail shows), not this subscriber's. NEVER throws, never logs an address.
 *
 * THE EVENT NAMES OF THE ADDRESS ARE TO BE MEASURED ON THE TEST SHOP (the module's event names are not written anywhere the build can check): an
 * event name that nothing emits is a subscriber that never fires, and the profile event still works alone. `DATA_CHANGED_EVENTS` is the one list to correct.
 */
export const DATA_CHANGED_EVENTS = ["customer.updated", "customer-address.created", "customer-address.updated"] as const

export default async function customerDataChangedMail({ event, container }: SubscriberArgs<{ id: string }>) {
  const id = event.data?.id
  if (!id) return
  try {
    let customerId = id
    if (event.name.startsWith("customer-address.")) {
      const customers = container.resolve<{
        listCustomerAddresses: (filters: { id: string }, config: { take: number; select: string[] }) => Promise<{ customer_id?: string | null }[]>
      }>(Modules.CUSTOMER)
      const [address] = await customers.listCustomerAddresses({ id }, { take: 1, select: ["id", "customer_id"] })
      if (!address?.customer_id) return
      customerId = address.customer_id
    }
    await notifyCustomerUpdated(container, { customer_id: customerId })
  } catch (error) {
    try {
      container
        .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
        .warn(`customer data change event ${event.name}: the mail was not prepared (${(error as Error)?.name ?? "error"})`)
    } catch {
      // no logger: nothing to say it to
    }
  }
}

export const config: SubscriberConfig = {
  event: [...DATA_CHANGED_EVENTS],
}
