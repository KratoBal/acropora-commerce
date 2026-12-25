import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"

import { surplusOperations } from "../workflows/utils/gift-card-surplus/operations"
import { returnGiftCardSurplus } from "../workflows/utils/gift-card-surplus/surplus"

/**
 * EVERY CONFIRMED ORDER EDIT (the OS's item change, the split, the shipping method change, the admin's own edit): if the
 * order now costs less than a gift card paid on it, the surplus goes back to the card (card d305e78a). The hourly-free
 * safety net is the `gift-card-surplus` job.
 */
export default async function orderEditedGiftCardSurplus({ event, container }: SubscriberArgs<{ order_id: string }>) {
  const orderId = event.data?.order_id
  if (!orderId) return
  await returnGiftCardSurplus(orderId, surplusOperations(container))
}

export const config: SubscriberConfig = {
  event: "order-edit.confirmed",
}
