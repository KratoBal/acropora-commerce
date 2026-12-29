import type { ExecArgs } from "@medusajs/framework/types"

import { checkFailedRefunds } from "../workflows/utils/failed-refunds"
import { failedRefundOperations } from "../workflows/utils/failed-refunds-operations"

/**
 * READ-ONLY: which orders the daily check (`jobs/failed-refunds.ts`) WOULD mark for a refund the bank sent back. Writes nothing in the shop
 * and nothing at Stripe. To be run on the live shop before the job's first round (acrobot 85488).
 *
 *   medusa exec ./src/scripts/look-for-failed-refunds.ts
 *
 * Prints order and payment ids and amounts; no customer data, no key.
 */
export default async function lookForFailedRefunds({ container }: ExecArgs) {
  const report = await checkFailedRefunds(failedRefundOperations(container), { write: false })
  console.log(JSON.stringify({ read_only: true, ...report, unseen: report.unseen.length }, null, 1))
}
