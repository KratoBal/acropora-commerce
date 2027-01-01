import { createHash } from "node:crypto"

import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"

import { addressConfirmed } from "../customer-address/known-address"
import type { ImportedCustomer, LazyPasswordDeps } from "./lazy-password"
import { checkUnasPassword, osUnasLoginConfig } from "./os-check"

export type ProviderIdentity = {
  provider_metadata?: Record<string, unknown> | null
  auth_identity?: { id: string; app_metadata?: Record<string, unknown> | null } | null
}

/**
 * THE PLACEHOLDER'S MARK IS THE FINGERPRINT OF ITS OWN PASSWORD HASH (sha256 of the stored scrypt hash). The forgotten-password mail
 * lets the customer set a NEW password through the stock route, which changes the hash but not `app_metadata`; a mark that were a plain
 * flag would then let the OLD UNAS password overwrite the password the customer just chose. With the fingerprint, an identity is a
 * placeholder only while its hash is still the one the placeholder was made with.
 */
const hashFingerprint = (identity: ProviderIdentity | null): string | null => {
  const hash = identity?.provider_metadata?.password
  return typeof hash === "string" && hash ? createHash("sha256").update(hash).digest("hex") : null
}

/** A placeholder is an identity whose password is still the unusable one the shop made it with: nobody can sign in with it. */
export const isPlaceholderIdentity = (identity: ProviderIdentity): boolean => {
  const mark = identity.auth_identity?.app_metadata?.unas_placeholder
  const fingerprint = hashFingerprint(identity)
  return typeof mark === "string" && !!fingerprint && mark === fingerprint
}

/**
 * Whether nobody signs in with an identity: it names no living customer (a deleted one is not `living`) and no other actor. Medusa writes the
 * actor as `<type>_id`, so any other filled entry of that shape is an owner.
 */
export const isOwnerlessIdentity = (metadata: Record<string, unknown> | null | undefined, living: (customerId: string) => boolean): boolean =>
  !Object.entries(metadata ?? {}).some(
    ([key, value]) => key.endsWith("_id") && !!value && (key !== "customer_id" || (typeof value === "string" && living(value)))
  )

/**
 * The lazy transfer's reads and writes against the Medusa customer and auth modules, and the OS check. An imported customer is an
 * ACCOUNT whose stored address is the lowercase one (the import stores it so) and which carries `metadata.unas_customer_id`.
 */
export const lazyPasswordDeps = (scope: MedusaContainer, env: NodeJS.ProcessEnv = process.env): LazyPasswordDeps => {
  const customers = scope.resolve(Modules.CUSTOMER)
  const auth = scope.resolve(Modules.AUTH)
  const providerIdentityOf = async (entityId: string): Promise<ProviderIdentity | null> =>
    (
      (await auth.listProviderIdentities(
        { provider: "emailpass", entity_id: entityId },
        { relations: ["auth_identity"] }
      )) as unknown as ProviderIdentity[]
    )[0] ?? null
  return {
    importedCustomer: async (emailLower) => {
      const rows = (await customers.listCustomers(
        { email: emailLower, has_account: true },
        { select: ["id", "metadata"], take: 2 }
      )) as unknown as { id: string; metadata: Record<string, unknown> | null }[]
      const imported = rows.filter((r) => typeof r.metadata?.unas_customer_id === "string")
      if (imported.length !== 1) return null
      const metadata = imported[0]!.metadata ?? {}
      const out: ImportedCustomer = {
        id: imported[0]!.id,
        unas_username: typeof metadata.unas_username === "string" && metadata.unas_username.trim() ? metadata.unas_username : null,
        blocked: metadata.unas_blocked === true,
        metadata,
      }
      return out
    },
    confirmedAccount: async (emailLower) => {
      const [row, second] = (await customers.listCustomers(
        { email: emailLower, has_account: true },
        { select: ["id", "email", "metadata"], take: 2 }
      )) as unknown as { id: string; email: string; metadata: Record<string, unknown> | null }[]
      if (!row || second || typeof row.metadata?.unas_customer_id === "string") return null
      return (await addressConfirmed(scope, row)) ? { id: row.id } : null
    },
    passwordIdentity: async (entityId) => {
      const identity = await providerIdentityOf(entityId)
      if (!identity?.auth_identity) return null
      const { id, app_metadata } = identity.auth_identity
      const customerId = app_metadata?.customer_id
      // a deleted customer is not listed
      const customer = typeof customerId === "string" ? await customers.listCustomers({ id: customerId }, { select: ["id"], take: 1 }) : []
      return { id, placeholder: isPlaceholderIdentity(identity), ownerless: isOwnerlessIdentity(app_metadata, () => customer.length > 0) }
    },
    checkUnas: (username, password) => checkUnasPassword(osUnasLoginConfig(env), username, password),
    createIdentity: async (entityId, password, customerId, placeholder) => {
      const result = await auth.register("emailpass", { body: { email: entityId, password } } as never)
      if (!result.success || !result.authIdentity) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "the password identity could not be made")
      const fingerprint = placeholder ? hashFingerprint(await providerIdentityOf(entityId)) : null
      if (placeholder && !fingerprint) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "the placeholder's hash could not be read")
      await auth.updateAuthIdentities({
        id: result.authIdentity.id,
        app_metadata: placeholder ? { customer_id: customerId, unas_placeholder: fingerprint } : { customer_id: customerId },
      })
    },
    replacePlaceholder: async (entityId, password, customerId) => {
      const result = await auth.updateProvider("emailpass", { entity_id: entityId, password })
      if (!result.success) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "the placeholder's password could not be replaced")
      const identity = await providerIdentityOf(entityId)
      if (!identity?.auth_identity) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "the placeholder identity is gone")
      // the module MERGES what it is given: without the null the old mark would stay, and Medusa's deletion reads any other entry as another owner
      await auth.updateAuthIdentities({
        id: identity.auth_identity.id,
        app_metadata: { customer_id: customerId, unas_placeholder: null },
      })
    },
    deleteIdentity: async (id) => {
      await auth.deleteAuthIdentities([id])
    },
    markTransferred: async (customer, at) => {
      await customers.updateCustomers(customer.id, {
        metadata: { ...customer.metadata, unas_password_transferred_at: at.toISOString() },
      })
    },
  }
}
