import { MedusaResponse } from "@medusajs/framework/http"
import { AuthenticatedMedusaRequest } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { createCustomerAccountWorkflow } from "@medusajs/medusa/core-flows"

import {
  completeGoogleLogin,
  GoogleLoginError,
} from "../../../../workflows/utils/google-login/complete"
import { notifyGoogleLinked } from "../../../../workflows/utils/google-login/notify"
import type { StorePostGoogleLoginCompleteType } from "../validators"

/**
 * POST /store/google-login/complete: the storefront has the token of Google's callback (an auth identity, no customer yet) and asks the shop to finish the sign-in: tie it to the customer with this address, or make the account.
 * The rules and why are in `completeGoogleLogin`. The caller is the bearer of that token (`allowUnregistered`); the token names the identity, nothing in the body does.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<StorePostGoogleLoginCompleteType>,
  res: MedusaResponse
) => {
  const authIdentityId = req.auth_context?.auth_identity_id
  if (!authIdentityId) {
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Not signed in.")
  }
  const authModule = req.scope.resolve(Modules.AUTH)
  const customerModule = req.scope.resolve(Modules.CUSTOMER)

  try {
    const result = await completeGoogleLogin(
      {
        retrieveAuthIdentity: (id) =>
          authModule.retrieveAuthIdentity(id, { relations: ["provider_identities"] }) as never,
        updateAuthIdentity: (data) => authModule.updateAuthIdentities(data),
        listPasswordIdentities: async (email) =>
          (await authModule.listProviderIdentities(
            { provider: "emailpass", entity_id: email },
            { relations: ["auth_identity"] }
          )) as never,
        isVerified: async (id, entityId) =>
          (
            await authModule.listAuthVerifications(
              { auth_identity_id: id, entity_id: entityId },
              { select: ["id", "verified_at"] }
            )
          ).some((v) => !!v.verified_at),
        deleteAuthIdentities: (ids) => authModule.deleteAuthIdentities(ids),
        listCustomersByEmail: async (email) =>
          (await customerModule.listCustomers(
            { email },
            { select: ["id", "email", "has_account", "first_name", "last_name"] }
          )) as never,
        createCustomerAccount: async (input) => {
          const { result } = await createCustomerAccountWorkflow(req.scope).run({
            input: {
              authIdentityId: input.authIdentityId,
              customerData: {
                email: input.email,
                first_name: input.first_name,
                last_name: input.last_name,
              },
            },
          })
          return { id: (result as { id: string }).id }
        },
        notifyLinked: (n) => notifyGoogleLinked(req.scope, n),
      },
      { authIdentityId, create: req.validatedBody?.create === true }
    )
    res.json(result)
  } catch (error) {
    if (error instanceof GoogleLoginError) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, error.message)
    }
    throw error
  }
}
