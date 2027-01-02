import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { openStaffCartLink } from "../../../../workflows/utils/staff-cart/link"
import { staffLinkOperations } from "../../../../workflows/utils/staff-cart/operations"
import { answerRefusal } from "../../../refusal"
import { staffLinkSecret } from "../config"
import type { StoreOpenStaffCartLinkType } from "../validators"

/**
 * POST /store/staff-cart-link/open: the postcode or the phone number the colleague took. On a match the cart id, which the
 * storefront keeps in its cart cookie, and the unique pieces are held for it again (`held` says when another cart has one).
 * From here on the customer is in the normal checkout.
 */
export const POST = async (req: MedusaRequest<StoreOpenStaffCartLinkType>, res: MedusaResponse) => {
  const { token, ...answer } = req.validatedBody
  try {
    res.json(await openStaffCartLink(token, answer, staffLinkOperations(req.scope), staffLinkSecret()))
  } catch (error) {
    if (!answerRefusal(res, error, { keepCode: true })) throw error
  }
}
