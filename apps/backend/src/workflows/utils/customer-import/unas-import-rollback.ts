import { MedusaError } from "@medusajs/framework/utils"

import { UNAS_IMPORT_ACTION, UNAS_IMPORT_MARK } from "./unas-customers"

/**
 * THE K6 IMPORT'S NEW CUSTOMERS TAKEN BACK (the switchover plan's T2 rollback; acrobot 77856). The admin delete
 * (`DELETE /admin/customers/:id`) cannot do it: it deletes the customer's auth identity too, and a customer the import made has none
 * (the lazy password transfer makes it later), so it fails with `not_found`. This tool soft-deletes through the customer module, and
 * ONLY what the import CREATED and nobody has used since:
 *
 *   to_delete       `unas_import` is the import's mark AND `unas_import_action` is `created` (or a person named its id, for a customer
 *                   written before the action mark existed), and no order, no auth identity, no loyalty balance
 *   has_orders      an order points at it: a real customer now, never deleted
 *   has_account     an auth identity is tied to it (the lazy password transfer or a Google sign-in ran): a real account now
 *   has_points      a non-zero loyalty balance (reverse the K7 opening first, `import-unas-points.ts` reverse)
 *   not_created     carries the import's mark, but a promoted guest or an annotated account (an existing shop customer), or no
 *                   action mark and not named by a person: counted, never deleted
 *
 * The plan writes nothing. The apply plans again right before deleting (a customer used in between is not deleted), and runs only
 * when the confirmation repeats the plan's `to_delete` count.
 */
export type RollbackCandidate = { id: string; email: string | null; metadata: Record<string, unknown> | null }

export type RollbackDeps = {
  /** every customer carrying the import's mark (`metadata.unas_import`), with its metadata */
  imported(): Promise<RollbackCandidate[]>
  /** of these ids, the ones an order points at */
  withOrders(ids: string[]): Promise<Set<string>>
  /** of these customers, the ones an auth identity is tied to (by `app_metadata.customer_id`, or an emailpass identity on the address) */
  withAccount(customers: RollbackCandidate[]): Promise<Set<string>>
  /** of these ids, the ones with a non-zero loyalty balance */
  withPoints(ids: string[]): Promise<Set<string>>
}

/** The two auth reads the account check needs (the auth module's own methods, narrowed). */
export type RollbackAuth = {
  listAuthIdentities(filters: object, config: { select: string[]; take: number; skip: number; order: object }): Promise<unknown[]>
  listProviderIdentities(filters: { provider: string; entity_id: string }, config: { select: string[]; take: number }): Promise<unknown[]>
}

/**
 * WHICH CANDIDATES HAVE AN ACCOUNT: an auth identity tied to the customer (`app_metadata.customer_id`: the lazy password transfer and a
 * Google sign-in both do it), OR an emailpass identity on the customer's address, even before it is tied (barracuda on #1199): a sign-up
 * started after the import has its identity already, and deleting the customer would leave that account without an owner.
 */
export const customersWithAccount = async (auth: RollbackAuth, candidates: RollbackCandidate[], page = 500): Promise<Set<string>> => {
  const wanted = new Set(candidates.map((c) => c.id))
  const hit = new Set<string>()
  for (let skip = 0; ; skip += page) {
    const rows = (await auth.listAuthIdentities({}, { select: ["id", "app_metadata"], take: page, skip, order: { id: "ASC" } })) as {
      app_metadata?: Record<string, unknown> | null
    }[]
    for (const a of rows) {
      const id = a.app_metadata?.customer_id
      if (typeof id === "string" && wanted.has(id)) hit.add(id)
    }
    if (rows.length < page) break
  }
  for (const c of candidates) {
    if (hit.has(c.id) || !c.email) continue
    for (const spelling of new Set([c.email, c.email.toLowerCase()])) {
      if ((await auth.listProviderIdentities({ provider: "emailpass", entity_id: spelling }, { select: ["id"], take: 1 })).length) {
        hit.add(c.id)
        break
      }
    }
  }
  return hit
}

export type RollbackStatus = "to_delete" | "has_orders" | "has_account" | "has_points" | "not_created"
export const ROLLBACK_STATUSES: readonly RollbackStatus[] = ["to_delete", "has_orders", "has_account", "has_points", "not_created"]

export type RollbackPlan = {
  items: { id: string; unas_customer_id: string | null; status: RollbackStatus }[]
  counts: Record<RollbackStatus, number>
  to_delete: string[]
}

export const planRollback = async (deps: RollbackDeps, namedIds: readonly string[] = []): Promise<RollbackPlan> => {
  const named = new Set(namedIds)
  const all = (await deps.imported()).filter((c) => c.metadata?.unas_import === UNAS_IMPORT_MARK)
  const created = all.filter((c) => {
    const action = c.metadata?.unas_import_action
    return action === UNAS_IMPORT_ACTION.created || (action === undefined && named.has(c.id))
  })
  const ids = created.map((c) => c.id)
  const [orders, accounts, points] = await Promise.all([deps.withOrders(ids), deps.withAccount(created), deps.withPoints(ids)])
  const createdIds = new Set(ids)
  const items = all.map((c) => {
    const status: RollbackStatus = !createdIds.has(c.id)
      ? "not_created"
      : orders.has(c.id)
        ? "has_orders"
        : accounts.has(c.id)
          ? "has_account"
          : points.has(c.id)
            ? "has_points"
            : "to_delete"
    const unasId = c.metadata?.unas_customer_id
    return { id: c.id, unas_customer_id: typeof unasId === "string" || typeof unasId === "number" ? String(unasId) : null, status }
  })
  const counts = Object.fromEntries(ROLLBACK_STATUSES.map((s) => [s, 0])) as Record<RollbackStatus, number>
  for (const item of items) counts[item.status]++
  return { items, counts, to_delete: items.filter((i) => i.status === "to_delete").map((i) => i.id) }
}

/** The input: base64 of `{"mode":"plan"}` or `{"mode":"apply","confirm_delete":N}`, optional `named_ids` (customers written before the action mark). */
export type RollbackInput = { mode: "plan"; named_ids: string[] } | { mode: "apply"; confirm_delete: number; named_ids: string[] }

export const decodeRollbackInput = (raw: string | null): RollbackInput => {
  if (!raw) throw new MedusaError(MedusaError.Types.INVALID_DATA, "no input: the base64 of a JSON object as the one word after the script path")
  let json: unknown
  try {
    json = JSON.parse(Buffer.from(raw, "base64").toString("utf8"))
  } catch {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "the input is not base64 of valid JSON")
  }
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "the input must be a JSON object")
  const o = json as Record<string, unknown>
  const mode = o.mode ?? "plan"
  if (mode !== "plan" && mode !== "apply") throw new MedusaError(MedusaError.Types.INVALID_DATA, "mode must be plan or apply")
  const named = o.named_ids ?? []
  if (!Array.isArray(named) || !named.every((id) => typeof id === "string" && /^cus_[A-Za-z0-9]+$/.test(id)))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "named_ids must be a list of customer ids (cus_...)")
  if (mode === "plan") return { mode, named_ids: named as string[] }
  if (!Number.isInteger(o.confirm_delete)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "apply needs confirm_delete: the plan's to_delete count")
  return { mode, confirm_delete: o.confirm_delete as number, named_ids: named as string[] }
}

/**
 * The deletion: plans AGAIN (fresh: a customer used since the first plan is not deleted), refuses unless the confirmation is that
 * fresh plan's count, then soft-deletes exactly its `to_delete` ids.
 */
export const applyRollback = async (
  input: Extract<RollbackInput, { mode: "apply" }>,
  deps: RollbackDeps,
  softDelete: (ids: string[]) => Promise<void>
): Promise<{ refused: string } | { deleted: number; plan: RollbackPlan }> => {
  const plan = await planRollback(deps, input.named_ids)
  if (input.confirm_delete !== plan.to_delete.length)
    return { refused: `the confirmation (${input.confirm_delete}) does not repeat the plan (${plan.to_delete.length} to delete)` }
  if (plan.to_delete.length) await softDelete(plan.to_delete)
  return { deleted: plan.to_delete.length, plan }
}
