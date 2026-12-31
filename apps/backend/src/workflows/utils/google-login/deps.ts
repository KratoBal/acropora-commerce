import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createCustomerAccountWorkflow } from "@medusajs/medusa/core-flows"

import { VERIFIED_EMAIL_METADATA_KEY, addressConfirmed } from "../customer-address/known-address"
import { confirmAddress } from "../customer-address/settle-address"
import { STOREFRONT_LOCALE_KEY } from "../order-locale"
import type { GoogleLoginDeps } from "./complete"
import { signLinkToken, usableLinkSecret } from "./link-token"
import { notifyGoogleLinkConfirmation, notifyGoogleLinked } from "./notify"

/** The shop's signing secret (the same one that signs its auth tokens). */
export const googleLoginSecret = (scope: MedusaContainer): string => {
  const config = scope.resolve<{ projectConfig: { http: { jwtSecret?: string } } }>(
    ContainerRegistrationKeys.CONFIG_MODULE
  )
  return config.projectConfig.http.jwtSecret ?? ""
}

/** The real services behind `completeGoogleLogin` and `confirmGoogleLink` (the logic itself is tested over fakes). */
export const googleLoginDeps = (scope: MedusaContainer): GoogleLoginDeps => {
  const authModule = scope.resolve(Modules.AUTH)
  const customerModule = scope.resolve(Modules.CUSTOMER)
  const pg = scope.resolve(ContainerRegistrationKeys.PG_CONNECTION) as unknown as {
    raw(sql: string, bindings: unknown[]): Promise<{ rows?: { id: string; app_metadata: Record<string, unknown> | null }[] }>
  }
  return {
    retrieveAuthIdentity: (id) =>
      authModule.retrieveAuthIdentity(id, { relations: ["provider_identities"] }) as never,
    updateAuthIdentity: (data) => authModule.updateAuthIdentities(data),
    // the auth module filters no JSON field (account-deletion/deps.ts reads the same way)
    listPasswordIdentitiesOf: async (customerId) =>
      (
        await pg.raw(
          `SELECT ai.id, ai.app_metadata FROM auth_identity ai
            WHERE ai.deleted_at IS NULL AND ai.app_metadata->>'customer_id' = ?
              AND EXISTS (SELECT 1 FROM provider_identity pi WHERE pi.auth_identity_id = ai.id AND pi.provider = 'emailpass' AND pi.deleted_at IS NULL)`,
          [customerId]
        )
      ).rows ?? [],
    isAddressConfirmed: (customer) => addressConfirmed(scope, customer),
    confirmAddress: (id, options) => confirmAddress(scope, id, options),
    deleteAuthIdentities: (ids) => authModule.deleteAuthIdentities(ids),
    listCustomersByEmail: async (email) =>
      (await customerModule.listCustomers(
        { email },
        { select: ["id", "email", "has_account", "first_name", "last_name", "metadata"] }
      )) as never,
    // the module's update types are narrow, but its service hands `data` to the entity as it is (measured in customer-module.js), and `has_account` is a model field
    markHasAccount: (id) =>
      customerModule.updateCustomers(id, { has_account: true } as never),
    createCustomerAccount: async (input) => {
      const { result } = await createCustomerAccountWorkflow(scope).run({
        input: {
          authIdentityId: input.authIdentityId,
          customerData: {
            email: input.email,
            first_name: input.first_name,
            last_name: input.last_name,
            // Hungarian is the absence of the key, as for every account made before it
            metadata: {
              ...(input.locale === "en" ? { [STOREFRONT_LOCALE_KEY]: input.locale } : {}),
              ...(input.address_confirmed ? { [VERIFIED_EMAIL_METADATA_KEY]: input.email.trim().toLowerCase() } : {}),
            },
          },
        },
      })
      return { id: (result as { id: string }).id }
    },
    sendLinkConfirmation: async (input) => {
      // a shop without a usable secret (unset, too short, or Medusa's default) signs nothing: no link goes, the storefront offers the password sign-in
      const secret = googleLoginSecret(scope)
      if (!usableLinkSecret(secret)) return false
      return notifyGoogleLinkConfirmation(scope, {
        customer_id: input.customer_id,
        email: input.to,
        name: input.name,
        locale: input.locale,
        token: signLinkToken(
          {
            authIdentityId: input.authIdentityId,
            customerId: input.customer_id,
            email: input.email,
          },
          secret
        ),
      })
    },
    notifyLinked: (n) => notifyGoogleLinked(scope, n),
  }
}
