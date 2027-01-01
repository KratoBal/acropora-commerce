import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { addCustomLine } from "../../../../../workflows/utils/custom-line/add"
import { customLineOperations } from "../../../../../workflows/utils/custom-line/operations"
import type { AdminPostOrderCustomLineType } from "./validators"

/**
 * POST /admin/orders/:id/custom-lines  { request_id, title, quantity, unit_price, expected_total, actor }
 *
 * A line with its own name and price on a placed order (phone orders, card 551c792e): `{ item_id, quantity, unit_price,
 * order_total, vat_rate }`; 404, or 409 `{ code, message }` (the OS decides by the code, shows the message).
 * `edit_open` and `busy` may be sent again with the same request id.
 */
export const POST = async (req: AuthenticatedMedusaRequest<AdminPostOrderCustomLineType>, res: MedusaResponse) => {
  const result = await addCustomLine(req.params.id, req.validatedBody, customLineOperations(req.scope))
  switch (result.status) {
    case "not_found":
      res.status(404).json({ message: "Nincs ilyen rendelés." })
      return
    case "refused":
      res.status(409).json({ code: result.code, message: result.message })
      return
    case "done": {
      const { status: _status, ...body } = result
      res.json(body)
    }
  }
}
