import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { CUSTOMER_SELF_DATA_CHANGED_EVENT } from "../api/store/customers/me/self-data-changed"

import { notifyCustomerUpdated } from "../workflows/utils/webshop-mail/account-mails"

/**
 * THE CUSTOMER CHANGED THEIR OWN DATA (card cdb171a9; Balázs's UNAS text 2). It listens to ONE event, the store routes' own
 * (`CUSTOMER_SELF_DATA_CHANGED_EVENT`, src/api/store/customers/me/self-data-changed.ts): the profile, an address added, changed or removed by
 * the customer. NOT the customer module's address events (`customer.customer-address.*` come for every address written, the cutover's import
 * included) and NOT the workflow `customer.updated` (an admin's edit too): barracuda on commerce #1180. Whether a change is worth a mail is
 * `notifyCustomerUpdated`'s question (a hash of what the mail shows). NEVER throws.
 */
export const DATA_CHANGED_EVENTS = [CUSTOMER_SELF_DATA_CHANGED_EVENT] as const

export default async function customerDataChangedMail({ event, container }: SubscriberArgs<{ id: string }>) {
  const customerId = event.data?.id
  if (!customerId) return
  try {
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
