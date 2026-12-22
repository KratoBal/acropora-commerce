import { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"

import { UNAS_IMPORT_MARK } from "../workflows/utils/customer-import/unas-customers"
import {
  type RollbackCandidate,
  type RollbackDeps,
  applyRollback,
  decodeRollbackInput,
  planRollback,
} from "../workflows/utils/customer-import/unas-import-rollback"
import { loyaltyOperations } from "../workflows/utils/loyalty/loyalty"
import { inputArgument } from "../workflows/utils/order-payment/refund-measure"

/**
 * THE K6 IMPORT'S NEW CUSTOMERS TAKEN BACK (the switchover plan's T2 rollback; acrobot 77856). The rules are in
 * `workflows/utils/customer-import/unas-import-rollback.ts`.
 *
 *   medusa exec ./src/scripts/rollback-unas-customers.ts <base64 of the JSON below>
 *
 *   {"mode":"plan"}                                    nothing is written: per status the counts (to_delete, has_orders, has_account,
 *                                                      has_points, not_created) and the ids of the ones that are not deleted
 *   {"mode":"apply","confirm_delete":N}                plans again, and soft-deletes the to_delete customers when N is that plan's count
 *   "named_ids": ["cus_..."]                           (either mode) a customer written before the action mark, named by a person
 *
 * Run the K7 reverse first (`import-unas-points.ts` reverse): a customer with a non-zero balance is not deleted. Output: `MEASURE-RESULT`
 * lines with counts and customer ids; a name or an address is never printed.
 */
const out = (section: string, value: unknown) => {
  console.log(`MEASURE-RESULT ${section} ${JSON.stringify(value)}`)
}

const PAGE = 500

export default async function rollbackUnasCustomers({ container, args }: ExecArgs) {
  const input = decodeRollbackInput(inputArgument(args ?? []))
  const customers = container.resolve(Modules.CUSTOMER)
  const auth = container.resolve(Modules.AUTH)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const loyalty = loyaltyOperations(container)

  const deps: RollbackDeps = {
    async imported() {
      // the module filters do not reach into metadata: page through and keep the import's mark (a shop of this size: a few pages)
      const found: RollbackCandidate[] = []
      for (let skip = 0; ; skip += PAGE) {
        const page = (await customers.listCustomers(
          {},
          { select: ["id", "email", "metadata"], take: PAGE, skip, order: { id: "ASC" } }
        )) as unknown as RollbackCandidate[]
        for (const c of page) if (c.metadata?.unas_import === UNAS_IMPORT_MARK) found.push(c)
        if (page.length < PAGE) break
      }
      return found
    },
    async withOrders(ids) {
      const hit = new Set<string>()
      for (let i = 0; i < ids.length; i += PAGE) {
        const { data } = await query.graph({ entity: "order", filters: { customer_id: ids.slice(i, i + PAGE) }, fields: ["id", "customer_id"] })
        for (const o of data as { customer_id?: string | null }[]) if (o.customer_id) hit.add(o.customer_id)
      }
      return hit
    },
    async withAccount(candidates) {
      // an auth identity is tied to a customer by `app_metadata.customer_id` (the lazy password transfer and a Google sign-in both do it)
      const wanted = new Set(candidates.map((c) => c.id))
      const hit = new Set<string>()
      for (let skip = 0; ; skip += PAGE) {
        const page = (await auth.listAuthIdentities({}, { select: ["id", "app_metadata"], take: PAGE, skip, order: { id: "ASC" } })) as unknown as {
          app_metadata?: Record<string, unknown> | null
        }[]
        for (const a of page) {
          const id = a.app_metadata?.customer_id
          if (typeof id === "string" && wanted.has(id)) hit.add(id)
        }
        if (page.length < PAGE) break
      }
      return hit
    },
    async withPoints(ids) {
      const hit = new Set<string>()
      for (const id of ids) if ((await loyalty.balanceOf(id)) !== 0) hit.add(id)
      return hit
    },
  }

  const report = (plan: Awaited<ReturnType<typeof planRollback>>) => {
    out("plan", { counts: plan.counts, to_delete: plan.to_delete.length })
    for (const status of ["has_orders", "has_account", "has_points"] as const)
      out(status, plan.items.filter((i) => i.status === status).map((i) => ({ id: i.id, unas_customer_id: i.unas_customer_id })))
  }

  if (input.mode === "plan") {
    report(await planRollback(deps, input.named_ids))
    return
  }
  const result = await applyRollback(input, deps, async (ids) => {
    for (let i = 0; i < ids.length; i += PAGE) await customers.softDeleteCustomers(ids.slice(i, i + PAGE))
  })
  if ("refused" in result) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `refused: ${result.refused}`)
  report(result.plan)
  out("applied", { deleted: result.deleted })
}
