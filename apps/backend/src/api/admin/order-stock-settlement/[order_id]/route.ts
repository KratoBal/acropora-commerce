import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { stockSettlementOperations } from "../../../../workflows/utils/webshop-stock/operations"
import { settleStock } from "../../../../workflows/utils/webshop-stock/settle"
import type { AdminPostOrderStockSettlementType } from "../validators"

/**
 * POST /admin/order-stock-settlement/:order_id  { invoice_id, lines: [{item_id, quantity}] }
 *
 * The OS invoiced these lines and booked the sale: their reserved pieces leave the shop's stock and the reservation
 * (`workflows/utils/webshop-stock/settle.ts`). Repeating it for the same invoice moves nothing.
 */
export const POST = async (req: AuthenticatedMedusaRequest<AdminPostOrderStockSettlementType>, res: MedusaResponse) => {
  const result = await settleStock(req.params.order_id, req.validatedBody, stockSettlementOperations(req.scope))
  if (result.status === "not_found") res.status(404).json({ message: "Nincs ilyen rendelés." })
  else if (result.status === "invalid") res.status(422).json({ message: result.message })
  else res.json(result)
}
