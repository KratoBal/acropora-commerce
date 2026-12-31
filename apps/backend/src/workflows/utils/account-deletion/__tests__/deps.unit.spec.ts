import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { accountDeletionDeps } from "../deps"

/**
 * THE REAL READ SEES THE SOFT-DELETED ROW (barracuda 76187, 1). What must fail: the customer read without `withDeleted` (a repeat after a failed
 * sign-in deletion would stop on NOT_FOUND and the sign-in would stay); the soft-deleted state not passed on.
 */
describe("accountDeletionDeps.customer", () => {
  it("reads with the soft-deleted rows, and says when the row is already deleted", async () => {
    const asked: unknown[] = []
    const scope = {
      resolve: (key: string) => {
        if (key === Modules.CUSTOMER)
          return {
            listCustomers: async (filter: unknown, config: unknown) => {
              asked.push({ filter, config })
              return [{ id: "cus_1", email: "torolt-cus_1@torolt.invalid", deleted_at: new Date(), addresses: [] }]
            },
          }
        if (key === ContainerRegistrationKeys.PG_CONNECTION || key === ContainerRegistrationKeys.LOGGER) return {}
        return {}
      },
    }
    const row = await accountDeletionDeps(scope as never).customer("cus_1")
    expect(asked).toEqual([{ filter: { id: "cus_1" }, config: expect.objectContaining({ withDeleted: true }) }])
    expect(row).toMatchObject({ id: "cus_1", deleted: true })
  })
})

describe("accountDeletionDeps.loyaltyForfeit", () => {
  it("the ledger names the customer, or the staff member who deleted the account", async () => {
    const rows: unknown[] = []
    const scope = { resolve: () => ({ addEntryChecked: async (row: unknown) => (rows.push(row), { status: "ok" }) }) }
    await accountDeletionDeps(scope as never).loyaltyForfeit("cus_1", -5, "own")
    await accountDeletionDeps(scope as never, { actor: "usr_7", reason: "asked" }).loyaltyForfeit("cus_1", -5, "own")
    expect(rows).toEqual([
      expect.objectContaining({ actor: "customer", reason: "own" }),
      expect.objectContaining({ actor: "usr_7", reason: "asked" }),
    ])
  })
})

/**
 * THE METADATA IS REPLACED, NOT WRITTEN THROUGH THE MODULE (card 4beec2a3): Medusa merges it into the stored one, and every earlier key would
 * stay. On a real Postgres: `deleted-account-metadata.integration.spec.ts`. What must fail: the metadata handed to the module's update.
 */
describe("accountDeletionDeps.anonymize", () => {
  it("hands the module the row's own fields only, then replaces the whole metadata of that row", async () => {
    const calls: unknown[][] = []
    const scope = {
      resolve: (key: string) => {
        if (key === Modules.CUSTOMER) return { updateCustomers: async (...args: unknown[]) => void calls.push(["module", ...args]) }
        if (key === ContainerRegistrationKeys.PG_CONNECTION)
          return { raw: async (sql: string, bindings: unknown[]) => (calls.push(["sql", sql, bindings]), {}) }
        return {}
      },
    }
    const metadata = { account_deleted_at: "2026-12-29T18:00:00.000Z", os_notified: false as const }
    const row = { email: "torolt-cus_1@torolt.invalid", first_name: null, last_name: null, phone: null, company_name: null }
    await accountDeletionDeps(scope as never).anonymize("cus_1", { ...row, metadata })
    expect(calls).toEqual([
      ["module", "cus_1", row],
      ["sql", "UPDATE customer SET metadata = ?::jsonb WHERE id = ?", [JSON.stringify(metadata), "cus_1"]],
    ])
  })
})
