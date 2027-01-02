import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { changeStaffCartContact } from "../../../../../workflows/utils/staff-cart/link"
import {
  loadStaffCart,
  openStaffCartOf,
  staffLinkOperations,
  updateStaffCartContact,
} from "../../../../../workflows/utils/staff-cart/operations"
import { answerRefusal } from "../../../../refusal"
import { presentStaffCart } from "../../present"
import type { AdminChangeStaffCartContactType } from "../../validators"

/**
 * POST /admin/staff-carts/:id/contact: a mistyped e-mail or delivery address corrected. The earlier link stops opening;
 * the colleague sends a new one.
 */
export const POST = async (req: MedusaRequest<AdminChangeStaffCartContactType>, res: MedusaResponse) => {
  const { email, shipping_address } = req.validatedBody
  try {
    const cart = await openStaffCartOf(req.scope, req.params.id)
    await changeStaffCartContact(
      cart,
      { email, shipping_address },
      {
        ...staffLinkOperations(req.scope),
        update: (cartId, change) => updateStaffCartContact(req.scope, cartId, change),
      }
    )
    res.json({ cart: presentStaffCart((await loadStaffCart(req.scope, cart.id))!) })
  } catch (error) {
    if (!answerRefusal(res, error)) throw error
  }
}
