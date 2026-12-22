import { type LoyaltyOperations, adjustLoyalty } from "./loyalty"
import { REASON_MAX } from "../../../modules/loyalty/types"
import type { UnasBalanceRow } from "./unas-opening-balance"
import { openingRoundOf, reversalReference } from "./unas-opening-rounds"

/**
 * THE K7 OPENING BALANCES TAKEN BACK (the switchover plan's T3 rollback; acrobot 77786, 77808). The ledger never updates a row: the way
 * back is one opposite `adjustment` per opening row, under its own key `unas-nyito-vissza:<UNAS customer id>`, so a second run stores
 * nothing twice. It runs from the SAME rows file the import ran from (the keys), and reads everything else from the ledger.
 *
 * Per row:
 *   not_applied        no opening row under `unas-nyito:<id>`: nothing to take back
 *   already_reversed   every opening of the customer was taken back: a second run
 *   to_reverse         the customer's balance (after a merge, the merged account's) still holds the opening points: one row of -points
 *   overdraw           the balance is below the opening points (spent since): NOTHING is written, the customer is listed with the
 *                      balance; the ledger would refuse it anyway (it never goes below zero), and a partial take-back is a person's call
 *
 * After a second switchover the opening that STANDS is taken back, under its own round's key (`unas-opening-rounds.ts`).
 *
 * The plan writes nothing: the merge chain is followed by reading `mergedInto` only (`followMerge` sweeps on the way, which writes).
 */
export { REVERSAL_REFERENCE_PREFIX, reversalReference } from "./unas-opening-rounds"
export const REVERSAL_ACTOR = "system:unas-opening-reversal"
const MERGE_HOPS = 5

export const reversalReason = (unasId: string, round = 1): string =>
  `UNAS nyitó egyenleg visszavétele (az átállás visszaállítása, UNAS vevő ${unasId}${round > 1 ? `, ${round}. kör` : ""})`.slice(0, REASON_MAX)

export type ReversalStatus = "not_applied" | "already_reversed" | "to_reverse" | "overdraw"
export const REVERSAL_STATUSES: readonly ReversalStatus[] = ["not_applied", "already_reversed", "to_reverse", "overdraw"]

export type ReversalItem = {
  unas_id: string
  status: ReversalStatus
  /** the opening row's customer (a guest before a merge keeps its row): where the opposite row is written */
  customer_id: string | null
  /** the opening points; the reversal writes their negative */
  points: number
  /** the balance read for the decision (the merged account's after a merge), on `to_reverse` and `overdraw` */
  balance: number | null
  /** the round of the opening it is about */
  round: number
}

export type ReversalPlan = {
  items: ReversalItem[]
  counts: Record<ReversalStatus, number>
  reversals: number
  reversal_points: number
}

type PlanOps = Pick<LoyaltyOperations, "findByReference" | "balanceOf" | "mergedInto">

/** The merge chain's end, READ ONLY (the plan must not sweep). */
const targetOf = async (ops: Pick<LoyaltyOperations, "mergedInto">, customerId: string): Promise<string> => {
  const chain = [customerId]
  for (let hop = 0; hop < MERGE_HOPS; hop++) {
    const next = await ops.mergedInto(chain[chain.length - 1] as string)
    if (!next || chain.includes(next)) break
    chain.push(next)
  }
  return chain[chain.length - 1] as string
}

export const planReversal = async (rows: readonly Pick<UnasBalanceRow, "unas_id">[], ops: PlanOps): Promise<ReversalPlan> => {
  const items: ReversalItem[] = []
  for (const row of rows) {
    const { standing, reversed } = await openingRoundOf((reference) => ops.findByReference(reference), row.unas_id)
    const last = standing ?? reversed
    if (!last) {
      items.push({ unas_id: row.unas_id, status: "not_applied", customer_id: null, points: 0, balance: null, round: 1 })
      continue
    }
    const opening = last.entry
    const base = { unas_id: row.unas_id, customer_id: opening.customer_id, points: opening.points, round: last.round }
    if (!standing) {
      items.push({ ...base, status: "already_reversed", balance: null })
      continue
    }
    const balance = await ops.balanceOf(await targetOf(ops, opening.customer_id))
    items.push({ ...base, status: balance >= opening.points ? "to_reverse" : "overdraw", balance })
  }
  const counts = Object.fromEntries(REVERSAL_STATUSES.map((s) => [s, 0])) as Record<ReversalStatus, number>
  for (const item of items) counts[item.status]++
  const reversing = items.filter((item) => item.status === "to_reverse")
  return { items, counts, reversals: reversing.length, reversal_points: reversing.reduce((sum, item) => sum + item.points, 0) }
}

export type ReversalOutcome = {
  created: number
  replayed: number
  /** the ledger refused it at write time (the balance fell since the plan, or the key is another movement's): named, not written */
  refused: { unas_id: string; why: string }[]
  failed: { unas_id: string }[]
}

/** The opposite rows, one each, through the same `adjustLoyalty` the import and the OS's manual correction use. */
export const applyReversal = async (plan: ReversalPlan, ops: LoyaltyOperations): Promise<ReversalOutcome> => {
  const outcome: ReversalOutcome = { created: 0, replayed: 0, refused: [], failed: [] }
  for (const item of plan.items.filter((i) => i.status === "to_reverse")) {
    try {
      const result = await adjustLoyalty(
        ops,
        {
          customer_id: item.customer_id as string,
          points: -item.points,
          reason: reversalReason(item.unas_id, item.round),
          reference: reversalReference(item.unas_id, item.round),
        },
        REVERSAL_ACTOR,
      )
      if (result.status === "created") outcome.created++
      else if (result.status === "replayed") outcome.replayed++
      else outcome.refused.push({ unas_id: item.unas_id, why: result.status })
    } catch {
      outcome.failed.push({ unas_id: item.unas_id })
    }
  }
  return outcome
}

/** May a reverse run on this plan? Only when the caller repeated exactly the plan's reversal count and point sum. */
export const reversalConfirmedBy = (
  input: { mode: string; confirm_reversals?: number; confirm_points?: number },
  plan: Pick<ReversalPlan, "reversals" | "reversal_points">
): boolean => input.mode === "reverse" && input.confirm_reversals === plan.reversals && input.confirm_points === plan.reversal_points
