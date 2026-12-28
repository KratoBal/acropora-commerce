import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { clearShippingTracking } from "../../../../../workflows/utils/order-tracking"
import type { AdminClearShippingTrackingType } from "../../validators"

/**
 * POST /admin/order-shipping-notice/:order_id/clear { tracking_number } -> { cleared }
 *
 * The OS calls this when a parcel was cancelled at the carrier: the shipping notice's number comes off the order, a canceled one
 * too (card 16852913). `cleared: false`: another number stands there, or none; nothing was written. 404: no such order. No mail
 * goes, and the parcel itself is the OS's matter.
 */
export const POST = async (req: AuthenticatedMedusaRequest<AdminClearShippingTrackingType>, res: MedusaResponse) => {
  const { order_id } = req.params
  const result = await clearShippingTracking(req.scope, order_id, req.validatedBody.tracking_number)
  if (result === "not_found") {
    res.status(404).json({ message: "Nincs ilyen rendelés." })
    return
  }
  // the order module keeps no change record, so the log says who asked
  if (result === "cleared")
    req.scope
      .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      .info(`Order ${order_id}: the cancelled parcel's number was taken off (by ${req.auth_context.actor_id}).`)
  res.json({ cleared: result === "cleared" })
}
