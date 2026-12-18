import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { LIST_FIELDS, collectorOrNotFound, maskAddress } from "../helpers"

/** GET /admin/test-mails/:id: one collected mail WITH its body (an admin only), the recipient masked. */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const collector = collectorOrNotFound(req.scope)
  const [row] = await collector.listTestMails({ id: req.params.id }, { select: [...LIST_FIELDS, "text", "html"], take: 1 })
  if (!row) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Nincs ilyen teszt-levél.")
  res.json({ test_mail: { ...row, to: maskAddress(row.to) } })
}
