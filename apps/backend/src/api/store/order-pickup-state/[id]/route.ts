import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { computePickupState, pickupStateOperations } from "../../../../workflows/utils/pickup-state"

/**
 * GET /store/order-pickup-state/:id
 *
 * Where the pickup half of the order's mixed cart stands (pickup-state.ts).
 * `:id` is the shipped order. Guarded like the order read itself
 * (`guardOrderRead` in middlewares.ts): the order's customer, or the view
 * signature for this order; anyone else gets the same 404.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  res.setHeader("Cache-Control", "private, no-store")
  res.json({ pickup: await computePickupState(pickupStateOperations(req.scope), req.params.id) })
}
