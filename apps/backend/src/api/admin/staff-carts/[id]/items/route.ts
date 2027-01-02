import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import {
  addStaffCartItems,
  loadStaffCart,
  openStaffCartOf,
} from "../../../../../workflows/utils/staff-cart/operations"
import { answerRefusal } from "../../../../refusal"
import { presentStaffCart } from "../../present"
import type { AdminAddStaffCartItemType } from "../../validators"

/** POST /admin/staff-carts/:id/items: one more item, through the add-to-cart workflow and its checks. */
export const POST = async (req: MedusaRequest<AdminAddStaffCartItemType>, res: MedusaResponse) => {
  try {
    const cart = await openStaffCartOf(req.scope, req.params.id)
    await addStaffCartItems(req.scope, cart.id, [req.validatedBody])
    res.json({ cart: presentStaffCart((await loadStaffCart(req.scope, cart.id))!) })
  } catch (error) {
    if (!answerRefusal(res, error)) throw error
  }
}
