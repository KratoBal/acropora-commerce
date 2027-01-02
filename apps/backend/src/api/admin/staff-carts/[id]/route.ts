import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { staffCartOf } from "../../../../workflows/utils/staff-cart/link"
import { loadStaffCart } from "../../../../workflows/utils/staff-cart/operations"
import { presentStaffCart } from "../present"

/** GET /admin/staff-carts/:id: a telephone order's cart, also after it became an order. */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const cart = staffCartOf(await loadStaffCart(req.scope, req.params.id))
  if (!cart) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Nincs ilyen telefonos kosár.")
  res.json({ cart: presentStaffCart(cart) })
}
