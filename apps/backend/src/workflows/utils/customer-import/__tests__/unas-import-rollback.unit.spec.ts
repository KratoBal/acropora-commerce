import { UNAS_IMPORT_MARK } from "../unas-customers"
import {
  applyRollback,
  customersWithAccount,
  decodeRollbackInput,
  planRollback,
  type RollbackAuth,
  type RollbackCandidate,
  type RollbackDeps,
} from "../unas-import-rollback"

/*
  WHAT TURNS THIS RED (the switchover plan's T2 rollback; acrobot 77856): a promoted guest or an annotated account (an existing shop
  customer) being deleted; a created customer with an order, an account (auth identity) or a loyalty balance being deleted; a customer
  without the import's mark counted at all; a customer written before the action mark deleted without a person naming it; the apply
  deleting on a stale plan (a customer used since) or without the fresh plan's exact count.
*/
const customer = (id: string, action?: string, mark: string = UNAS_IMPORT_MARK): RollbackCandidate => ({
  id,
  email: `${id}@example.test`,
  metadata: { unas_import: mark, unas_customer_id: id.replace("cus_", ""), ...(action ? { unas_import_action: action } : {}) },
})

const depsOf = (
  candidates: RollbackCandidate[],
  used: { orders?: string[]; accounts?: string[]; points?: string[] } = {}
): RollbackDeps & { calls: string[] } => {
  const calls: string[] = []
  return {
    calls,
    imported: async () => candidates,
    withOrders: async (ids) => new Set(ids.filter((id) => used.orders?.includes(id))),
    withAccount: async (cs) => new Set(cs.map((c) => c.id).filter((id) => used.accounts?.includes(id))),
    withPoints: async (ids) => new Set(ids.filter((id) => used.points?.includes(id))),
  }
}

describe("planRollback", () => {
  it("deletes only what the import created and nobody used; names every other status", async () => {
    const plan = await planRollback(
      depsOf(
        [
          customer("cus_new", "created"),
          customer("cus_ordered", "created"),
          customer("cus_signedin", "created"),
          customer("cus_points", "created"),
          customer("cus_promoted", "promoted"),
          customer("cus_annotated", "annotated"),
          customer("cus_legacy"),
          customer("cus_other", "created", "valami-mas"),
        ],
        { orders: ["cus_ordered", "cus_promoted"], accounts: ["cus_signedin", "cus_annotated"], points: ["cus_points"] }
      )
    )
    expect(Object.fromEntries(plan.items.map((i) => [i.id, i.status]))).toEqual({
      cus_new: "to_delete",
      cus_ordered: "has_orders",
      cus_signedin: "has_account",
      cus_points: "has_points",
      cus_promoted: "not_created",
      cus_annotated: "not_created",
      cus_legacy: "not_created",
    })
    expect(plan.to_delete).toEqual(["cus_new"])
    expect(plan.counts).toEqual({ to_delete: 1, has_orders: 1, has_account: 1, has_points: 1, not_created: 3 })
  })

  it("a customer written before the action mark is deleted only when a person names it, and still only if unused", async () => {
    const deps = depsOf([customer("cus_legacy"), customer("cus_legacy_used")], { orders: ["cus_legacy_used"] })
    expect((await planRollback(deps)).to_delete).toEqual([])
    expect((await planRollback(deps, ["cus_legacy", "cus_legacy_used"])).to_delete).toEqual(["cus_legacy"])
    // a named id never turns a promoted guest into a deletable one
    expect((await planRollback(depsOf([customer("cus_promoted", "promoted")]), ["cus_promoted"])).to_delete).toEqual([])
  })
})

describe("applyRollback", () => {
  it("deletes the fresh plan's ids when the confirmation repeats its count, and nothing otherwise", async () => {
    const deleted: string[][] = []
    const softDelete = async (ids: string[]) => void deleted.push(ids)
    const deps = depsOf([customer("cus_a", "created"), customer("cus_b", "created")])
    expect(await applyRollback({ mode: "apply", confirm_delete: 1, named_ids: [] }, deps, softDelete)).toEqual({
      refused: "the confirmation (1) does not repeat the plan (2 to delete)",
    })
    expect(deleted).toEqual([])
    const done = await applyRollback({ mode: "apply", confirm_delete: 2, named_ids: [] }, deps, softDelete)
    expect("deleted" in done && done.deleted).toBe(2)
    expect(deleted).toEqual([["cus_a", "cus_b"]])
  })

  it("plans again before deleting: a customer used since the first plan is not deleted, and the old count is refused", async () => {
    const used: { orders: string[] } = { orders: [] }
    const deps = depsOf([customer("cus_a", "created"), customer("cus_b", "created")], used)
    expect((await planRollback(deps)).to_delete).toHaveLength(2)
    used.orders.push("cus_b") // an order came in between
    const deleted: string[][] = []
    const result = await applyRollback({ mode: "apply", confirm_delete: 2, named_ids: [] }, deps, async (ids) => void deleted.push(ids))
    expect(result).toEqual({ refused: "the confirmation (2) does not repeat the plan (1 to delete)" })
    expect(deleted).toEqual([])
  })
})

describe("customersWithAccount", () => {
  it("an identity tied to the customer, OR an emailpass identity on its address (in either spelling) before it is tied, is an account", async () => {
    const auth: RollbackAuth = {
      listAuthIdentities: async (_f, config) => (config.skip === 0 ? [{ app_metadata: { customer_id: "cus_tied" } }, { app_metadata: null }] : []),
      listProviderIdentities: async (filters) => (["Started@Example.test", "lower@example.test"].includes(filters.entity_id) ? [{ id: "pi" }] : []),
    }
    const hit = await customersWithAccount(auth, [
      { id: "cus_tied", email: "tied@example.test", metadata: null },
      { id: "cus_started", email: "Started@Example.test", metadata: null },
      { id: "cus_lower", email: "LOWER@example.test", metadata: null },
      { id: "cus_none", email: "none@example.test", metadata: null },
      { id: "cus_noemail", email: null, metadata: null },
    ])
    expect([...hit].sort()).toEqual(["cus_lower", "cus_started", "cus_tied"])
  })
})

describe("decodeRollbackInput", () => {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64")
  it("reads plan and apply; apply needs the count; named ids must be customer ids", () => {
    expect(decodeRollbackInput(b64({ mode: "plan" }))).toEqual({ mode: "plan", named_ids: [] })
    expect(decodeRollbackInput(b64({ mode: "apply", confirm_delete: 3, named_ids: ["cus_01ABC"] }))).toEqual({
      mode: "apply",
      confirm_delete: 3,
      named_ids: ["cus_01ABC"],
    })
    expect(() => decodeRollbackInput(b64({ mode: "apply" }))).toThrow(/confirm_delete/)
    expect(() => decodeRollbackInput(b64({ mode: "plan", named_ids: ["x; drop"] }))).toThrow(/named_ids/)
    expect(() => decodeRollbackInput(b64({ mode: "delete" }))).toThrow(/mode must be/)
  })
})
