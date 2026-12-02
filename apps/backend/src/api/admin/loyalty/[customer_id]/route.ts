import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { adminEntryView, loyaltyOperations, readLoyalty } from "../../../../workflows/utils/loyalty/loyalty"
import type { AdminGetLoyaltyParamsType } from "../validators"

/**
 * GET /admin/loyalty/:customer_id
 *
 * A customer's balance and the newest rows of the ledger (reason and actor included: the OS is the staff's view).
 * A guest merged into a registered account (`merged_into`) is read as that account, and the answer names it. 404: no such customer.
 *
 * THIS READ CAN WRITE (barracuda, #926): following a merged guest sweeps what was left on it over to the account
 * (`followMerge`), the same movement the next credit would make. Repeating it moves nothing.
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const query = req.validatedQuery as AdminGetLoyaltyParamsType
  const result = await readLoyalty(loyaltyOperations(req.scope), req.params.customer_id, { limit: query.limit, checkCustomer: true })
  if (result.status === "customer_not_found") {
    res.status(404).json({ type: "not_found", message: "Nincs ilyen vevő." })
    return
  }
  res.json({
    customer_id: req.params.customer_id,
    // a merged guest is read as the account it was merged into (card e295215d): the OS can relink the card on this id
    ...(result.mergedInto ? { merged_into: result.mergedInto } : {}),
    balance: result.balance,
    entries: result.entries.map(adminEntryView),
  })
}
