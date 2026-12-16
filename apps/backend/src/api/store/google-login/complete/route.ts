import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { completeGoogleLogin } from "../../../../workflows/utils/google-login/complete"
import { googleCompleteError } from "../../../../workflows/utils/google-login/complete-error"
import { googleLoginDeps } from "../../../../workflows/utils/google-login/deps"
import type { StorePostGoogleLoginCompleteType } from "../validators"

/**
 * POST /store/google-login/complete: the storefront has the token of Google's callback (an auth identity, no customer yet) and asks the shop to finish the sign-in: tie it to the account with this address (at once for a gmail
 * address, after a confirmation link for any other), or make the account. The rules and why are in `completeGoogleLogin`. The caller is the bearer of that token (`allowUnregistered`); the token names the identity, nothing in the body does.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<StorePostGoogleLoginCompleteType>,
  res: MedusaResponse
) => {
  const authIdentityId = req.auth_context?.auth_identity_id
  if (!authIdentityId) {
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Not signed in.")
  }
  try {
    res.json(
      await completeGoogleLogin(googleLoginDeps(req.scope), {
        authIdentityId,
        create: req.validatedBody?.create === true,
        locale: req.validatedBody?.locale ?? "hu",
        names: { first_name: req.validatedBody?.first_name, last_name: req.validatedBody?.last_name },
      })
    )
  } catch (error) {
    const { answer, kind } = googleCompleteError(error)
    if (kind !== undefined) {
      // the full error stays in the log; the answer carries only its kind (`complete-error.ts`)
      try {
        req.scope.resolve("logger").error(`google-login complete failed (${kind})`, error as Error)
      } catch {
        // a missing logger must not hide the real answer
      }
    }
    throw answer
  }
}
