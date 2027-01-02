import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { openStaffCartOf, staffLinkOperations } from "../../../../../workflows/utils/staff-cart/operations"
import { sendStaffCartLink, sendStaffCartLinkDeps } from "../../../../../workflows/utils/staff-cart/send"
import { answerRefusal } from "../../../../refusal"
import type { AdminSendStaffCartLinkType } from "../../validators"

/**
 * POST /admin/staff-carts/:id/link: the link's mail to the cart's address. A new link ends the earlier one. The link
 * itself is NOT in the answer: it is the customer's, and an answer can end up in a log.
 */
export const POST = async (req: MedusaRequest<AdminSendStaffCartLinkType>, res: MedusaResponse) => {
  try {
    const cart = await openStaffCartOf(req.scope, req.params.id)
    res.json(
      await sendStaffCartLink(cart, req.validatedBody.actor, staffLinkOperations(req.scope), sendStaffCartLinkDeps(req.scope))
    )
  } catch (error) {
    if (!answerRefusal(res, error)) throw error
  }
}
