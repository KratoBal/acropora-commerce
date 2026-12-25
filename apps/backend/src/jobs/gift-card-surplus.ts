import type { MedusaContainer } from "@medusajs/framework/types"

import { surplusCandidates, surplusOperations } from "../workflows/utils/gift-card-surplus/operations"
import { returnGiftCardSurplus } from "../workflows/utils/gift-card-surplus/surplus"

/**
 * WHAT THE `order-edit.confirmed` RUN MISSED OR COULD NOT FINISH (card d305e78a), every fifteen minutes: the orders of the
 * last week with a gift card credit and a surplus, or a write-back whose ledger half may be missing. After three failed
 * runs an order is left to a person (the log says so).
 */
export default async function giftCardSurplusJob(container: MedusaContainer) {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
  const operations = surplusOperations(container)
  for (const orderId of await surplusCandidates(container, since)) await returnGiftCardSurplus(orderId, operations)
}

export const config = {
  name: "gift-card-surplus",
  schedule: "*/15 * * * *",
}
