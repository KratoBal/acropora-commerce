import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { checkFailedRefunds, failedRefundSummary } from "../workflows/utils/failed-refunds"
import { failedRefundOperations } from "../workflows/utils/failed-refunds-operations"

/**
 * THE CARD REFUNDS THE BANK SENT BACK, ONCE A DAY (card 909d3764): a called-off order gets the hand-refund mark, a live one a note; a refund still waiting at Stripe is listed on its order (card 2525e000). No money moves, no mail goes. See
 * `checkFailedRefunds`. The same round without writing: `medusa exec ./src/scripts/look-for-failed-refunds.ts`.
 */
export default async function failedRefundsJob(container: MedusaContainer) {
  const summary = failedRefundSummary(await checkFailedRefunds(failedRefundOperations(container), { write: true }))
  if (summary) container.resolve(ContainerRegistrationKeys.LOGGER).warn(summary)
}

export const config = {
  name: "failed-refunds",
  schedule: "50 3 * * *",
}
