import { Modules } from "@medusajs/framework/utils"

import { UNAS_IDENTITY } from "../customer-import/unas-customers"

/**
 * WHOSE ADDRESS IS IT (task megerositett-cim). An account is opened in one step and works at once; the address typed into it says
 * nothing about the person until its owner has confirmed it. What belongs to the ADDRESS (the guest records and points under it, the
 * bonuses, the mails written to it) waits for that; what belongs to the account (the cart, the orders, their mails) does not.
 *
 * THE MARK is `acropora_verified_email` on the customer's metadata, the confirmed address in lower case, and it counts only while it
 * equals the customer's CURRENT address: an address changed later is unconfirmed by itself. Only the server writes it
 * (`refuse-client-customer-metadata.ts` lets through no key the storefront does not send). The OS reads the same mark
 * (`medusa-customer-address.ts` there): a change here is a change there.
 */
export const VERIFIED_EMAIL_METADATA_KEY = "acropora_verified_email"

export type AddressRow = { id: string; email?: string | null; metadata?: Record<string, unknown> | null }
type Container = { resolve: <T = unknown>(key: string) => T }

export const addressOf = (row: Pick<AddressRow, "email">): string => row.email?.trim().toLowerCase() ?? ""

/** The mark alone, without a read. */
export const addressMarked = (row: AddressRow): boolean => {
  const address = addressOf(row)
  return address !== "" && row.metadata?.[VERIFIED_EMAIL_METADATA_KEY] === address
}

/** Brought over from the old shop: its address comes from our own records (`unas_identity`, server-written like the mark). */
export const importedCustomer = (row: Pick<AddressRow, "metadata">): boolean =>
  (Object.values(UNAS_IDENTITY) as unknown[]).includes(row.metadata?.unas_identity)

/**
 * HAS THE OWNER CONFIRMED IT: the mark, or the auth module's own record (`verified_at`) on an identity tied to this customer. This is
 * the one to ask before a password is trusted as the owner's (the Google tie, the customer and the points import).
 */
export const addressConfirmed = async (container: Container, row: AddressRow): Promise<boolean> => {
  if (addressMarked(row)) return true
  const address = addressOf(row)
  if (!address) return false
  const auth = container.resolve(Modules.AUTH) as {
    listProviderIdentities: (
      filter: { entity_id: string },
      config: { relations: string[] }
    ) => Promise<{ entity_id: string; auth_identity?: { id: string; app_metadata?: Record<string, unknown> | null } | null }[]>
    listAuthVerifications: (
      filter: { auth_identity_id: string; entity_id: string },
      config: { select: string[] }
    ) => Promise<{ entity_id?: string; verified_at?: Date | string | null }[]>
  }
  // the stock sign-up keeps the address as it was typed: the stored spelling and the lower-case one
  for (const spelling of new Set([row.email!.trim(), address]))
    for (const way of await auth.listProviderIdentities({ entity_id: spelling }, { relations: ["auth_identity"] })) {
      if (!way.auth_identity || way.auth_identity.app_metadata?.customer_id !== row.id) continue
      const records = await auth.listAuthVerifications(
        { auth_identity_id: way.auth_identity.id, entity_id: way.entity_id },
        { select: ["id", "entity_id", "verified_at"] }
      )
      if (records.some((record) => record.entity_id === way.entity_id && !!record.verified_at)) return true
    }
  return false
}

/** MAY WHAT BELONGS TO THE ADDRESS GO TO THIS ACCOUNT: confirmed by its owner, or known from our own records. The same rule as the OS's. */
export const addressKnown = async (container: Container, row: AddressRow): Promise<boolean> =>
  importedCustomer(row) || (await addressConfirmed(container, row))
