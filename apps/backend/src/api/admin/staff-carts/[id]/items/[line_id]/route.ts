import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import {
  loadStaffCart,
  openStaffCartOf,
  setStaffCartLine,
} from "../../../../../../workflows/utils/staff-cart/operations"
import { answerRefusal } from "../../../../../refusal"
import { presentStaffCart } from "../../../present"
import type { AdminSetStaffCartLineType } from "../../../validators"

/** POST /admin/staff-carts/:id/items/:line_id: the line's quantity; 0 removes it. */
export const POST = async (req: MedusaRequest<AdminSetStaffCartLineType>, res: MedusaResponse) => {
  try {
    const cart = await openStaffCartOf(req.scope, req.params.id)
    await setStaffCartLine(req.scope, cart, req.params.line_id, req.validatedBody.quantity)
    res.json({ cart: presentStaffCart((await loadStaffCart(req.scope, cart.id))!) })
  } catch (error) {
    if (!answerRefusal(res, error)) throw error
  }
}
