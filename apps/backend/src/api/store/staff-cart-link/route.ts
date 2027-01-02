import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { viewStaffLink } from "../../../workflows/utils/staff-cart/link"
import { staffLinkOperations } from "../../../workflows/utils/staff-cart/operations"
import { answerRefusal } from "../../refusal"
import { staffLinkSecret } from "./config"
import type { StoreViewStaffCartLinkType } from "./validators"

/**
 * POST /store/staff-cart-link: what a telephone order's link shows before the contact check, at today's prices: the items
 * and what they cost. No name, address, phone, e-mail or cart id.
 */
export const POST = async (req: MedusaRequest<StoreViewStaffCartLinkType>, res: MedusaResponse) => {
  try {
    res.json(await viewStaffLink(req.validatedBody.token, staffLinkOperations(req.scope), staffLinkSecret()))
  } catch (error) {
    if (!answerRefusal(res, error, { keepCode: true })) throw error
  }
}
