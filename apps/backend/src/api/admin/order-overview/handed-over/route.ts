import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"

import { handedOverOrders } from "../../../../services/order-handed-over"

/**
 * THE ORDERS HANDED OVER, FOR THE ACROPORA OS: id and status, newest first (`order-handed-over.ts`, card 5f3248f4). The OS looks for the
 * ones without an invoice, and asks for their rows by `GET /admin/order-overview?order_ids=`.
 */
export const AdminGetHandedOverOrdersParams = z
  .object({
    limit: z.coerce.number().int().min(1).max(5000).default(1000),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict()

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const parsed = AdminGetHandedOverOrdersParams.safeParse(req.query ?? {})
  if (!parsed.success)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid handed-over orders query: ${parsed.error.issues.map((issue) => issue.message).join("; ")}`,
    )
  res.json({ ...(await handedOverOrders(req.scope, parsed.data)), ...parsed.data })
}
