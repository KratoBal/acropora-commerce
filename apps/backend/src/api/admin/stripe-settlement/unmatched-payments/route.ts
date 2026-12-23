import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"

import { createStripeReader } from "../../../../workflows/utils/stripe-settlement/reader"
import { unmatchedPayments } from "../../../../workflows/utils/stripe-settlement/unmatched"

/**
 * CARD MONEY WITH NO ORDER (acrobot 78759): what the first-24-hours check asks after the shop opens.
 *
 *   GET /admin/stripe-settlement/unmatched-payments?hours=24&grace_minutes=30
 *
 * READ ONLY, like its siblings: GET and nothing else, admin only, Stripe reached through the read-only reader. The answer carries the
 * intent id, its status, the amount and the time; no name, e-mail, card or cart. See `unmatched.ts` for what it does not cover.
 */
export const AdminGetUnmatchedPaymentsParams = z
  .object({
    hours: z.coerce.number().int().min(1).max(168).default(24),
    grace_minutes: z.coerce.number().int().min(0).max(240).default(30),
  })
  .strict()

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const parsed = AdminGetUnmatchedPaymentsParams.safeParse(req.query ?? {})
  if (!parsed.success)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid unmatched payments query: ${parsed.error.issues.map((issue) => issue.message).join("; ")}`,
    )
  const key = process.env.STRIPE_API_KEY?.trim() ?? ""
  if (!key) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "STRIPE_API_KEY is not set: there is nothing to read")
  res.json(
    await unmatchedPayments(
      {
        read: createStripeReader(key),
        payments: req.scope.resolve(Modules.PAYMENT) as never,
        query: req.scope.resolve(ContainerRegistrationKeys.QUERY) as never,
      },
      { hours: parsed.data.hours, graceMinutes: parsed.data.grace_minutes },
    ),
  )
}
