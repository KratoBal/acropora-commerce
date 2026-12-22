import { type LoyaltyOperations, adjustLoyalty } from "./loyalty"
import type { LoyaltyEntryRow } from "../../../modules/loyalty/service"
import { REASON_MAX, REFERENCE_MAX } from "../../../modules/loyalty/types"
import { MAX_ROUNDS, openingReference, openingRoundOf, reversalReference } from "./unas-opening-rounds"

/**
 * THE UNAS POINT BALANCES INTO THE LEDGER (card 4093890a, on dfb79916 and 98d100ad; Balázs 2026-09-08 and 2026-11-18): only the
 * BALANCE moves, not the movements. One `adjustment` row per customer with a non-zero balance, under the key
 * `unas-nyito:<UNAS customer id>`, so the same file sent twice stores each row once. A fractional balance is rounded UP to a whole
 * point. The rules sit here against injected operations, so they are measured without a database; `scripts/import-unas-points.ts`
 * binds them to the running Medusa. Nothing here talks to the UNAS: the rows come from a file the read-only export made
 * (`scripts/unas-points-export.py`).
 *
 * WHAT IS NOT DECIDED HERE (the migration runbook's cutover part): when the file is read, and what happens to a customer the shop
 * does not know yet. Such a customer is LISTED as unpaired, never created and never credited.
 */
export { OPENING_REFERENCE_PREFIX, openingReference } from "./unas-opening-rounds"
export const OPENING_ACTOR = "system:unas-opening-balance"

export const openingReason = (unasId: string, round = 1): string =>
  `UNAS nyitó egyenleg átvitele a költözéskor (UNAS vevő ${unasId}${round > 1 ? `, ${round}. kör` : ""})`.slice(0, REASON_MAX)

/** One UNAS customer as the export wrote it. `balance` may be fractional: the rounding is the plan's, not the export's. */
export type UnasBalanceRow = {
  unas_id: string
  /** lower-case: the key the plan pairs and groups by */
  email: string
  /** as the UNAS has it (trimmed): the shop may have stored the address with capitals, so both are asked for */
  email_as_written?: string
  balance: number
}

export type RowProblem = { index: number; problem: string }

/**
 * THE FILE'S ROWS, VALIDATED. A row that is not usable is named by its position and the reason, never by its content (the file
 * holds addresses). An id is the UNAS customer id, digits only (the OS parser holds the same rule).
 */
export const parseBalanceRows = (json: unknown): { rows: UnasBalanceRow[]; problems: RowProblem[] } => {
  if (!Array.isArray(json)) return { rows: [], problems: [{ index: -1, problem: "the file is not a JSON array" }] }
  const rows: UnasBalanceRow[] = []
  const problems: RowProblem[] = []
  json.forEach((raw, index) => {
    const row = raw as Record<string, unknown> | null
    const unasId = typeof row?.unas_id === "string" ? row.unas_id.trim() : ""
    const written = typeof row?.email === "string" ? row.email.trim() : ""
    const email = written.toLowerCase()
    const balance = row?.balance
    if (!/^\d+$/.test(unasId)) return void problems.push({ index, problem: "unas_id is not a customer id (digits only)" })
    if (reversalReference(unasId, MAX_ROUNDS).length > REFERENCE_MAX) return void problems.push({ index, problem: "unas_id is too long for a key" })
    if (!email.includes("@")) return void problems.push({ index, problem: "email is missing or not an address" })
    if (typeof balance !== "number" || !Number.isFinite(balance)) return void problems.push({ index, problem: "balance is not a number" })
    rows.push({ unas_id: unasId, email, email_as_written: written, balance })
  })
  return { rows, problems }
}

/** A fractional balance goes UP to a whole point (the decision); a whole one is unchanged. Only called for a positive balance. */
export const pointsOf = (balance: number): number => Math.ceil(balance)

/** An address as the plan prints it: the first letter and the domain, enough to find the customer, not enough to read it out. */
export const maskedEmail = (email: string): string => {
  const at = email.indexOf("@")
  return at < 1 ? "?" : `${email[0]}***${email.slice(at)}`
}

export type OpeningCustomer = {
  id: string
  has_account: boolean
  /** a guest the OS merged into an account (`merged_into`): not a live customer, never the one a credit goes to */
  merged_into: string | null
  /** `metadata.unas_customer_id`: the UNAS customer this record was tied to (the customer migration writes it) */
  unas_customer_id?: string | null
  /** `metadata.unas_identity`: HOW that tie came about; only `imported` and `verified` prove it (see `UNAS_IDENTITY_PROVEN`) */
  unas_identity?: string | null
}

/**
 * WHICH TIES TO A UNAS CUSTOMER ARE PROOF (barracuda 74710, acrobot 74712; the customer migration's K6 rule). The shop's registration does not
 * check the address, so an account found by e-mail alone may belong to a STRANGER who registered with an old customer's address first: crediting
 * it would hand the old customer's points to him. A credit goes only to a record whose UNAS id is the row's AND whose tie came from a verified
 * identity: `imported` (the migration created the record from the UNAS customer) or `verified` (the customer proved the UNAS password). A tie
 * that was merely written onto an existing account (`attached`), or none, is NOT proof: the row is listed as `unverified_account` and a human decides.
 */
export const UNAS_IDENTITY_PROVEN: readonly string[] = ["imported", "verified"]

/**
 * WHAT THE RECORD CLAIMS: its UNAS tie is this row's customer's, and the marker is one of the two that count. A claim is not yet proof for `verified`: the metadata is only a marker, so a
 * `verified` also needs the SERVER's own verification record of the account's address (`OpeningOperations.emailVerified`, the auth module's `verified_at`: the same `isVerified` the Google
 * sign-in uses). `imported` is written by the migration script on the records it creates (and the `unas_` keys cannot be sent by a client, see `refuse-client-customer-metadata.ts`).
 */
export const identityClaim = (customer: OpeningCustomer, unasId: string): "imported" | "verified" | null => {
  if (customer.unas_customer_id !== unasId) return null
  const how = customer.unas_identity ?? ""
  return UNAS_IDENTITY_PROVEN.includes(how) ? (how as "imported" | "verified") : null
}

export type OpeningOperations = {
  /** The shop's customers whose address is one of these spellings; the map's keys are the stored addresses LOWER-CASED. */
  customersByEmail(spellings: string[]): Promise<Map<string, OpeningCustomer[]>>
  findByReference(reference: string): Promise<LoyaltyEntryRow | null>
  /**
   * Does the SERVER hold a verification (`verified_at`) of this customer's address? Needed for the `verified` marker only. ABSENT = no: a caller that cannot answer never proves a
   * `verified` tie (fail closed).
   */
  emailVerified?(customerId: string): Promise<boolean>
}

export type PlanStatus =
  | "to_credit"
  | "already_applied"
  | "changed_since"
  | "zero"
  | "negative"
  | "unpaired"
  | "ambiguous_email"
  | "ambiguous_customer"
  | "unverified_account"

export type PlanItem = {
  unas_id: string
  email_masked: string
  balance: number
  /** whole points to credit; 0 for an item that is not credited */
  points: number
  status: PlanStatus
  customer_id: string | null
  /** the round the credit is written in: above 1 only when every earlier opening was taken back (`unas-opening-rounds.ts`) */
  round: number
}

export type OpeningPlan = {
  items: PlanItem[]
  counts: Record<PlanStatus, number>
  /** what an apply would credit: the items `to_credit` */
  credits: number
  credit_points: number
  /** how many of `credits` were credited before and taken back since: 0 on a first switchover */
  repeat_credits: number
}

const STATUSES: PlanStatus[] = [
  "to_credit",
  "already_applied",
  "changed_since",
  "zero",
  "negative",
  "unpaired",
  "ambiguous_email",
  "ambiguous_customer",
  "unverified_account",
]

/**
 * THE CUSTOMER A BALANCE GOES TO: the one with an account when the address has both a guest and an account, otherwise the one
 * there is. A merged guest is skipped (its points would follow the merge anyway, and the account it went into has the address
 * too). None left: unpaired. MORE THAN ONE of the kind that decides (two accounts, or two guests and no account) is `ambiguous`:
 * the shop keeps one guest and one account per address spelling (the unique index on email and has_account), so that happens only
 * when the address was stored in two spellings, and then nothing says which record the OS tied the loyalty card to (barracuda, #933).
 */
const pairWith = (candidates: OpeningCustomer[] | undefined): OpeningCustomer | "ambiguous" | null => {
  const live = (candidates ?? []).filter((c) => c.has_account || !c.merged_into)
  const accounts = live.filter((c) => c.has_account)
  const kind = accounts.length > 0 ? accounts : live
  if (kind.length > 1) return "ambiguous"
  return kind[0] ?? null
}

/**
 * THE PLAN: nothing is written. Every row gets exactly one status, so the counts add up to the file's rows (the caller checks it).
 * Two UNAS accounts with a balance on ONE address cannot be told apart (the OS refuses them the same way): both are listed, neither
 * is credited. A key already stored with the same points is `already_applied`; with other points the UNAS balance moved since
 * (`changed_since`), and the stored row is left alone: a second credit would double what was moved. A stored key that was TAKEN BACK since
 * is not a credit any more: the customer is `to_credit` again, in the next round, with today's balance.
 */
export const planOpening = async (rows: UnasBalanceRow[], ops: OpeningOperations): Promise<OpeningPlan> => {
  const nonzero = rows.filter((row) => row.balance !== 0)
  const perEmail = new Map<string, number>()
  for (const row of nonzero) perEmail.set(row.email, (perEmail.get(row.email) ?? 0) + 1)
  const spellings = new Set<string>()
  for (const row of nonzero) {
    spellings.add(row.email)
    if (row.email_as_written) spellings.add(row.email_as_written)
  }
  const customers = await ops.customersByEmail([...spellings])

  const items: PlanItem[] = []
  for (const row of rows) {
    const base = { unas_id: row.unas_id, email_masked: maskedEmail(row.email), balance: row.balance, points: 0, customer_id: null, round: 1 }
    if (row.balance === 0) {
      items.push({ ...base, status: "zero" })
      continue
    }
    if (row.balance < 0) {
      items.push({ ...base, status: "negative" })
      continue
    }
    if ((perEmail.get(row.email) ?? 0) > 1) {
      items.push({ ...base, status: "ambiguous_email" })
      continue
    }
    const customer = pairWith(customers.get(row.email))
    if (!customer) {
      items.push({ ...base, status: "unpaired" })
      continue
    }
    if (customer === "ambiguous") {
      items.push({ ...base, status: "ambiguous_customer" })
      continue
    }
    // the address alone is not an identity: an account without a proven tie to THIS UNAS customer is a conflict for a human, never a credit
    const claim = identityClaim(customer, row.unas_id)
    const proven = claim === "imported" || (claim === "verified" && (await ops.emailVerified?.(customer.id)) === true)
    if (!proven) {
      items.push({ ...base, status: "unverified_account", customer_id: customer.id })
      continue
    }
    const points = pointsOf(row.balance)
    const { standing, reversed } = await openingRoundOf((reference) => ops.findByReference(reference), row.unas_id)
    const status: PlanStatus = !standing ? "to_credit" : standing.entry.points === points ? "already_applied" : "changed_since"
    const round = standing?.round ?? (reversed?.round ?? 0) + 1
    items.push({ ...base, points: status === "to_credit" ? points : 0, customer_id: customer.id, status, round })
  }

  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<PlanStatus, number>
  for (const item of items) counts[item.status]++
  const credited = items.filter((item) => item.status === "to_credit")
  return {
    items,
    counts,
    credits: credited.length,
    credit_points: credited.reduce((sum, item) => sum + item.points, 0),
    repeat_credits: credited.filter((item) => item.round > 1).length,
  }
}

export type ApplyOutcome = {
  created: number
  replayed: number
  /** the stored key belongs to a different movement, or the customer vanished since the plan: named, not credited */
  refused: { unas_id: string; why: string }[]
  failed: { unas_id: string }[]
}

/**
 * THE CREDITS, ONE ROW EACH, through the same `adjustLoyalty` the OS's manual credit uses (it follows a merged guest, answers a
 * key already stored as a replay, and refuses a conflicting one). One customer's failure does not stop the others; it is named.
 */
export const applyOpening = async (plan: OpeningPlan, ops: LoyaltyOperations): Promise<ApplyOutcome> => {
  const outcome: ApplyOutcome = { created: 0, replayed: 0, refused: [], failed: [] }
  for (const item of plan.items.filter((i) => i.status === "to_credit")) {
    try {
      const result = await adjustLoyalty(
        ops,
        {
          customer_id: item.customer_id as string,
          points: item.points,
          reason: openingReason(item.unas_id, item.round),
          reference: openingReference(item.unas_id, item.round),
        },
        OPENING_ACTOR,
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

export type OpeningInput =
  | { mode: "plan"; file: string }
  // `confirm_live_shop`: the live shop's host name, only for a live run (`unas-opening-write-guard.ts`)
  | { mode: "apply"; file: string; confirm_credits: number; confirm_points: number; confirm_live_shop?: string }
  // the way back (the switchover plan's T3; `unas-opening-reversal.ts`): a plan, then a reverse that repeats it
  | { mode: "reverse-plan"; file: string }
  | { mode: "reverse"; file: string; confirm_reversals: number; confirm_points: number; confirm_live_shop?: string }

/**
 * The live confirmation of a write, when given. A given but unusable one is an ERROR, never read as absent: the caller meant the live shop.
 */
const liveShopOf = (obj: Record<string, unknown>): { confirm_live_shop?: string } => {
  if (obj.confirm_live_shop === undefined) return {}
  const host = typeof obj.confirm_live_shop === "string" ? obj.confirm_live_shop.trim().toLowerCase() : ""
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) throw new Error("confirm_live_shop must be the live storefront's host name (no https://, no path)")
  return { confirm_live_shop: host }
}

/**
 * THE COMMAND'S INPUT: the base64 of a JSON object, the one word after the script path (the Medusa CLI takes no options, see
 * `inputArgument`). `apply` writes nothing unless it repeats the plan's credit count AND point sum: an apply is always an apply of
 * a plan somebody has read.
 */
export const decodeOpeningInput = (raw: string | null): OpeningInput => {
  if (!raw) throw new Error("no input: the base64 of a JSON object as the one word after the script path")
  let json: unknown
  try {
    json = JSON.parse(Buffer.from(raw, "base64").toString("utf8"))
  } catch {
    throw new Error("the input is not base64 of valid JSON")
  }
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("the input must be a JSON object")
  const obj = json as Record<string, unknown>
  const mode = obj.mode ?? "plan"
  if (mode !== "plan" && mode !== "apply" && mode !== "reverse-plan" && mode !== "reverse")
    throw new Error("mode must be plan, apply, reverse-plan or reverse")
  if (typeof obj.file !== "string" || !obj.file.trim()) throw new Error("file must be the path of the rows file")
  const file = obj.file.trim()
  if (mode === "plan" || mode === "reverse-plan") return { mode, file }
  if (mode === "reverse") {
    const reversals = obj.confirm_reversals
    const reversalPoints = obj.confirm_points
    if (!Number.isInteger(reversals) || !Number.isInteger(reversalPoints))
      throw new Error("reverse needs confirm_reversals and confirm_points: the reversal plan's count and point sum")
    return { mode, file, confirm_reversals: reversals as number, confirm_points: reversalPoints as number, ...liveShopOf(obj) }
  }
  const count = obj.confirm_credits
  const points = obj.confirm_points
  if (!Number.isInteger(count) || !Number.isInteger(points))
    throw new Error("apply needs confirm_credits and confirm_points: the plan's credit count and point sum")
  return { mode, file, confirm_credits: count as number, confirm_points: points as number, ...liveShopOf(obj) }
}

/** May an apply run on this plan? Only when the caller confirmed exactly what the plan says it would credit. */
export const confirmedBy = (input: OpeningInput, plan: Pick<OpeningPlan, "credits" | "credit_points">): boolean =>
  input.mode === "apply" && input.confirm_credits === plan.credits && input.confirm_points === plan.credit_points
