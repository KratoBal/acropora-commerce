import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { settleAddress } from "../../../../../workflows/utils/customer-address/settle-address"

/**
 * GET /store/customers/me/address-confirmation: whether the signed-in customer's address is confirmed (`waiting` until it is). The account
 * page asks on every visit, and that is what finishes an interrupted confirmation: the steps that waited for the address are run again
 * until all are done (`settleAddress`; nothing happens twice, and a settled account costs one read). A customer brought over from the old
 * shop is not asked: its address is known.
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const customerId = req.auth_context?.actor_id
  if (!customerId) {
    res.status(401).json({ type: "unauthorized", message: "Be kell jelentkezni." })
    return
  }
  const result = await settleAddress(req.scope, customerId)
  res.json({ status: result === "waiting" ? "waiting" : "confirmed" })
}
