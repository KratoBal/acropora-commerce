import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { createStaffCart } from "../../../workflows/utils/staff-cart/operations"
import { presentStaffCart } from "./present"
import type { AdminCreateStaffCartType } from "./validators"

/**
 * POST /admin/staff-carts: a cart for a customer on the phone. A REAL cart, built by the same workflows as the customer's
 * own, so the order it becomes passes the same checks; a draft order would skip `completeCartWorkflow` and all of them.
 * Catalogue items only: no custom price or name, no discount code, no cart metadata from the caller.
 */
export const POST = async (req: MedusaRequest<AdminCreateStaffCartType>, res: MedusaResponse) => {
  res.json({ cart: presentStaffCart(await createStaffCart(req.scope, req.validatedBody)) })
}
