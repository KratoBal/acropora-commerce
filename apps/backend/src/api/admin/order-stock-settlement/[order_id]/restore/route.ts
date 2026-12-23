import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { stockSettlementOperations } from "../../../../../workflows/utils/webshop-stock/operations"
import { restoreStock } from "../../../../../workflows/utils/webshop-stock/settle"
import type { AdminPostOrderStockSettlementType } from "../../validators"

/**
 * POST /admin/order-stock-settlement/:order_id/restore  { invoice_id, lines: [{item_id, quantity}] }
 *
 * The invoice was stornoed: while the order is live, its reservation comes back; the invoice is closed for good.
 */
export const POST = async (req: AuthenticatedMedusaRequest<AdminPostOrderStockSettlementType>, res: MedusaResponse) => {
  const result = await restoreStock(req.params.order_id, req.validatedBody, stockSettlementOperations(req.scope))
  if (result.status === "not_found") res.status(404).json({ message: "Nincs ilyen rendelés." })
  else if (result.status === "invalid") res.status(422).json({ message: result.message })
  else res.json(result)
}
