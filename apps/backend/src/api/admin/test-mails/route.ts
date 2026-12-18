import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { LIST_FIELDS, collectorOrNotFound, maskAddress } from "./helpers"
import type { AdminGetTestMailsParamsType } from "./validators"

/**
 * GET /admin/test-mails?limit=&offset=&since=&template=
 *
 * The test shop's collected mails, newest first, WITHOUT the body (acrobot 76657), the recipient masked: `{ items, count }`.
 */
export const GET = async (req: MedusaRequest<unknown, AdminGetTestMailsParamsType>, res: MedusaResponse) => {
  const { limit, offset, since, template } = req.validatedQuery as AdminGetTestMailsParamsType
  const collector = collectorOrNotFound(req.scope)
  const [rows, count] = await collector.listAndCountTestMails(
    { ...(since ? { created_at: { $gte: new Date(since) } } : {}), ...(template ? { template } : {}) },
    { select: LIST_FIELDS, order: { created_at: "DESC", id: "DESC" }, take: limit, skip: offset }
  )
  res.json({ items: rows.map((row) => ({ ...row, to: maskAddress(row.to) })), count })
}
