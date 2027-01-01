import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"

import { isOwnerlessIdentity, isPlaceholderIdentity, type ProviderIdentity } from "./deps"
import type { SetupAccount, SetupIdentity } from "./password-setup"

/** The module lists return 15 rows unless a page is asked for. */
const PAGE = 500

const everyPage = async <T>(read: (skip: number) => Promise<T[]>): Promise<T[]> => {
  const all: T[] = []
  for (let skip = 0; ; skip += PAGE) {
    const rows = await read(skip)
    all.push(...rows)
    if (rows.length < PAGE) return all
  }
}

/** Every account and every sign-in identity of the shop: what the plan is made from. */
export const readSetupWorld = async (
  scope: MedusaContainer
): Promise<{ accounts: SetupAccount[]; identities: SetupIdentity[] }> => {
  const customers = scope.resolve(Modules.CUSTOMER)
  const auth = scope.resolve(Modules.AUTH)
  const accounts = await everyPage(
    async (skip) =>
      (await customers.listCustomers(
        { has_account: true },
        { select: ["id", "email", "first_name", "last_name", "metadata"], take: PAGE, skip, order: { id: "ASC" } }
      )) as unknown as SetupAccount[]
  )
  const identities = await everyPage(
    async (skip) =>
      (await auth.listProviderIdentities(
        {},
        { relations: ["auth_identity"], take: PAGE, skip, order: { id: "ASC" } }
      )) as unknown as (ProviderIdentity & { provider: string; entity_id: string })[]
  )
  const living = new Set(accounts.map((account) => account.id))
  return {
    accounts,
    identities: identities.map((i) => {
      // without it a Google sign-in cannot be tied to its account and a placeholder reads as a password: no count is better than a wrong one
      if (!i.auth_identity)
        throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "a sign-in identity was read without its auth identity: who has got in cannot be told")
      const customerId = i.auth_identity.app_metadata?.customer_id
      return {
        provider: i.provider,
        entity_id: i.entity_id,
        customer_id: typeof customerId === "string" ? customerId : null,
        placeholder: isPlaceholderIdentity(i),
        ownerless: isOwnerlessIdentity(i.auth_identity.app_metadata, (id) => living.has(id)),
      }
    }),
  }
}
