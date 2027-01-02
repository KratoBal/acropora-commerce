import type { ExecArgs } from "@medusajs/framework/types"

import { checkFailedRefunds } from "../workflows/utils/failed-refunds"
import { failedRefundOperations } from "../workflows/utils/failed-refunds-operations"

/**
 * The daily check (`jobs/failed-refunds.ts`) by hand. Nothing is written at Stripe in either form.
 *
 *   medusa exec ./src/scripts/look-for-failed-refunds.ts          READ-ONLY: which orders the check WOULD touch. Writes nothing in the shop.
 *   medusa exec ./src/scripts/look-for-failed-refunds.ts write    The check itself, at once, ON A TEST KEY ONLY: a refund that waits at Stripe
 *                                                                 for a few minutes is gone by the job's hour (card 2525e000).
 *
 * Prints order and payment ids and amounts; no customer data, no key.
 */
export default async function lookForFailedRefunds({ container, args }: ExecArgs) {
  const write = args?.[0] === "write"
  if (args?.length && !write) throw new Error(`Unknown argument: ${args[0]} (only "write", or nothing)`)
  if (write && !/^(sk|rk)_test_/.test(process.env.STRIPE_API_KEY?.trim() ?? "")) throw new Error("The writing round by hand is for a Stripe test key only")
  const report = await checkFailedRefunds(failedRefundOperations(container), { write })
  console.log(JSON.stringify({ read_only: !write, ...report, unseen: report.unseen.length }, null, 1))
}
