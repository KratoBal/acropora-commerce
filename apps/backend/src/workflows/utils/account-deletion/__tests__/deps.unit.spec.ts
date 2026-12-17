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
