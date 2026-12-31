import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { requestAddressConfirmation } from "../../../../../../workflows/utils/customer-address/request-confirmation"

/**
 * POST /store/customers/me/address-confirmation/resend: a new confirmation mail to the account's own address (nothing is taken from the
 * body). At most three a day to one address, the sign-up's included (`request-confirmation.ts`): then 429.
 */
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const customerId = req.auth_context?.actor_id
  if (!customerId) throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Unauthorized")
  const status = await requestAddressConfirmation(req.scope, customerId)
  res.status(status === "too_many" ? 429 : status === "unavailable" ? 503 : 200).json({ status })
}
