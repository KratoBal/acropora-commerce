import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"

import { verifyAddressToken } from "../../../../../../workflows/utils/customer-address/address-token"
import { addressOf } from "../../../../../../workflows/utils/customer-address/known-address"
import { confirmAddress } from "../../../../../../workflows/utils/customer-address/settle-address"
import { googleLoginSecret } from "../../../../../../workflows/utils/google-login/deps"
import type { StorePostAddressConfirmType } from "../validators"

/**
 * POST /store/customers/me/address-confirmation/confirm: the mailed link, opened by the signed-in customer. Both halves are needed
 * (`address-token.ts`): the token shows that the mail was read, the session that the account is the reader's. So the token must name THIS
 * customer and the address the account has NOW; anything else is 400, with no detail. Confirming twice does nothing the second time.
 */
export const POST = async (req: AuthenticatedMedusaRequest<StorePostAddressConfirmType>, res: MedusaResponse) => {
  const customerId = req.auth_context?.actor_id
  if (!customerId) throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Unauthorized")
  const payload = verifyAddressToken(req.validatedBody.token, googleLoginSecret(req.scope))
  const customer = await req.scope.resolve(Modules.CUSTOMER).retrieveCustomer(customerId, { select: ["id", "email"] })
  const own = !!payload?.email && payload.customerId === customerId && payload.email === addressOf(customer)
  if (!own || (await confirmAddress(req.scope, customerId, { takesOver: false })) === "waiting")
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "The link is not valid or has expired.")
  res.json({ status: "confirmed" })
}
