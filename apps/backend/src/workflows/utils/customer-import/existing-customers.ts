import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import type { ExistingCustomer, ExistingLookup } from "./unas-customers"

/**
 * The shop's customers for a list of addresses, with whether an account's identity is VERIFIED: a password or other identity bound
 * to that customer (`app_metadata.customer_id`) with a verification record carrying `verified_at`. The same record the Google
 * sign-in reads (`isVerified`, google-login/deps.ts). No record means not verified: the import does not write on such an account.
 */
export const existingCustomersLookup = (container: MedusaContainer): ExistingLookup => {
  const customers = container.resolve(Modules.CUSTOMER)
  const auth = container.resolve(Modules.AUTH)
  return async (emails) => {
    const out = new Map<string, ExistingCustomer[]>()
    if (!emails.length) return out
    const rows = (await customers.listCustomers(
      { email: emails },
      { select: ["id", "email", "has_account", "metadata", "first_name", "last_name", "phone"], take: emails.length * 3 }
    )) as unknown as { id: string; email: string; has_account: boolean; metadata: Record<string, unknown> | null; first_name: string | null; last_name: string | null; phone: string | null }[]
    const accounts = rows.filter((r) => r.has_account)
    // one account at a time, with the same single-value filters the Google sign-in uses (google-login/deps.ts): the module's filters
    // take one value, and the accounts among a list of addresses are few
    const verified = new Set<string>()
    for (const account of accounts) {
      const identities = (await auth.listProviderIdentities(
        { entity_id: account.email.toLowerCase() },
        { relations: ["auth_identity"] }
      )) as unknown as { entity_id: string; auth_identity?: { id: string; app_metadata?: Record<string, unknown> | null } | null }[]
      for (const p of identities) {
        if (!p.auth_identity || p.auth_identity.app_metadata?.customer_id !== account.id) continue
        const checks = (await auth.listAuthVerifications(
          { auth_identity_id: p.auth_identity.id },
          { select: ["auth_identity_id", "entity_id", "verified_at"] }
        )) as unknown as { auth_identity_id: string; entity_id: string; verified_at: Date | string | null }[]
        if (checks.some((c) => c.auth_identity_id === p.auth_identity!.id && c.entity_id === p.entity_id && !!c.verified_at))
          verified.add(account.id)
      }
    }
    for (const r of rows) {
      const key = r.email.toLowerCase()
      out.set(key, [
        ...(out.get(key) ?? []),
        {
          id: r.id,
          has_account: r.has_account === true,
          metadata: r.metadata ?? null,
          first_name: r.first_name,
          last_name: r.last_name,
          phone: r.phone,
          verified: r.has_account === true && verified.has(r.id),
        },
      ])
    }
    return out
  }
}
