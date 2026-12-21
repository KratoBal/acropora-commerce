import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { Logger } from "@medusajs/framework/types"
import { buildModuleResourceEventName, CommonEvents, ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { notifyCustomerUpdated } from "../workflows/utils/webshop-mail/account-mails"

/**
 * THE CUSTOMER'S DATA CHANGED (card cdb171a9; Balázs's UNAS text 2). The profile is `customer.updated`; an address is the customer module's own
 * address event, whose payload is the ADDRESS id (`customer-address.*`), so the customer is looked up from it. Whether a change is worth a mail
 * is `notifyCustomerUpdated`'s question (a hash of what the mail shows), not this subscriber's. NEVER throws, never logs an address.
 *
 * THE ADDRESS EVENTS' NAMES ARE MEDUSA'S OWN, BUILT BY ITS OWN FUNCTION (acrobot 76983). They were written by hand as `customer-address.created`,
 * and measured on the test shop 2026-12-21 (murena's address at 09:26:27 UTC sent no mail): the customer module emits its automatic model
 * events as `<module>.<model>.<action>` (MedusaService.aggregatedEvents -> moduleEventBuilderFactory -> buildModuleResourceEventName, the module's
 * service name as the prefix), so the address is `customer.customer-address.created`, and a subscriber on the hand-written name never fired.
 * The profile is a WORKFLOW event (`CustomerWorkflowEvents.UPDATED`, `customer.updated`), not a module one.
 */
const addressEvent = (action: string) =>
  buildModuleResourceEventName({ prefix: Modules.CUSTOMER, objectName: "customer_address", action })

export const ADDRESS_CREATED_EVENT = addressEvent(CommonEvents.CREATED)
export const ADDRESS_UPDATED_EVENT = addressEvent(CommonEvents.UPDATED)

export const DATA_CHANGED_EVENTS = ["customer.updated", ADDRESS_CREATED_EVENT, ADDRESS_UPDATED_EVENT] as const

export default async function customerDataChangedMail({ event, container }: SubscriberArgs<{ id: string }>) {
  const id = event.data?.id
  if (!id) return
  try {
    let customerId = id
    if (event.name === ADDRESS_CREATED_EVENT || event.name === ADDRESS_UPDATED_EVENT) {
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
