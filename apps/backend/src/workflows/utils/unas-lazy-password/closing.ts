import { MedusaError } from "@medusajs/framework/utils"

import type { UnasCustomerRow } from "../customer-import/unas-customers"

/**
 * THE OLD SHOP'S CLOSING MAIL, ONCE (V1 K6, slice 3). Balázs, 2026-12-15: the mail goes BEFORE the switch, to every registered UNAS
 * customer, and Brevo sends it. So the recipients are the UNAS export's rows (`scripts/unas-customers-export.py`, the same file the
 * customer import reads), not the shop's accounts: before the switch nobody is in the new shop yet. The import's parser already keeps one
 * row per address (a second row with the same address is a row problem), so one address gets one mail.
 *
 * RESERVED BEFORE THE SEND (barracuda 74868): the customer's key is written, unique, BEFORE Brevo is asked, so two runs at once never both
 * send to one customer. Then:
 *   sent (201)                     the reservation becomes `sent`
 *   a sure refusal (4xx, render)   the reservation is released: a later run may try again
 *   unknown (no answer, 5xx)       it stays, as `uncertain`: no run sends it again, a person decides
 * A reservation a run left behind (`sending`, the run died) is as unknown as `uncertain`, and is counted with it.
 */
export type ClosingPlan = {
  eligible: UnasCustomerRow[]
  counts: { rows: number; row_problems: number; eligible: number; blocked: number; already_mailed: number; uncertain: number }
}

export const closingKeyOf = (row: Pick<UnasCustomerRow, "unas_id">) => `unas-closing:unas:${row.unas_id}`

/** `states`: each key's recorded state (`sending`, `sent`, `uncertain`); a key without a state was never reserved. */
export const planClosing = (rows: UnasCustomerRow[], rowProblems: number, states: Map<string, string>): ClosingPlan => {
  const counts = { rows: rows.length, row_problems: rowProblems, eligible: 0, blocked: 0, already_mailed: 0, uncertain: 0 }
  const eligible: UnasCustomerRow[] = []
  for (const row of rows) {
    if (row.blocked) {
      counts.blocked++
      continue
    }
    const state = states.get(closingKeyOf(row))
    if (state === "sent") {
      counts.already_mailed++
      continue
    }
    if (state !== undefined) {
      counts.uncertain++
      continue
    }
    eligible.push(row)
    counts.eligible++
  }
  return { eligible, counts }
}

export type ClosingInput =
  | { mode: "plan"; file: string }
  | { mode: "apply"; file: string; closes_at: string; confirm_count: number }

/** The script's argument: base64 of one JSON object. `example` is what the refusal shows. */
export const decodeScriptInput = (raw: string | null, example: string): Record<string, unknown> => {
  if (!raw) throw new MedusaError(MedusaError.Types.INVALID_DATA, `the input is base64 of ${example}`)
  let json: unknown
  try {
    json = JSON.parse(Buffer.from(raw, "base64").toString("utf8"))
  } catch {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "the input is not base64 of valid JSON")
  }
  return (json ?? {}) as Record<string, unknown>
}

export const decodeClosingInput = (raw: string | null): ClosingInput => {
  const o = decodeScriptInput(raw, '{"mode":"plan","file":"/path/customers.json"}')
  const file = typeof o.file === "string" ? o.file.trim() : ""
  if (!file) throw new MedusaError(MedusaError.Types.INVALID_DATA, "file must be the UNAS export's rows file")
  const mode = o.mode ?? "plan"
  if (mode === "plan") return { mode, file }
  if (mode !== "apply") throw new MedusaError(MedusaError.Types.INVALID_DATA, "mode must be plan or apply")
  const closes = typeof o.closes_at === "string" ? o.closes_at.trim() : ""
  if (!/^\d{4}-\d{2}-\d{2}$/.test(closes) || Number.isNaN(new Date(closes).getTime()))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "closes_at must be the closing day, YYYY-MM-DD")
  if (!Number.isInteger(o.confirm_count))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "apply needs confirm_count: the plan's eligible count")
  return { mode, file, closes_at: closes, confirm_count: o.confirm_count as number }
}

/** Why `apply` must not send, or null. `notReady`: why no mail could go now (the switch, the OS, Brevo, the address), or null. */
export const closingRefusal = (
  input: Extract<ClosingInput, { mode: "apply" }>,
  plan: ClosingPlan,
  notReady: string | null
): string | null => {
  if (notReady) return `the mail cannot go now (${notReady}): nothing is sent`
  if (input.confirm_count !== plan.counts.eligible)
    return `the confirmation does not repeat the plan (eligible ${plan.counts.eligible})`
  return null
}

export type ClosingSender = (row: UnasCustomerRow, closesAt: string) => Promise<{ sent: boolean; reason?: string }>
export type ClosingReservations = {
  /** `true` when THIS call reserved the key (one statement, unique key); `false`: another run holds it. */
  reserve(key: string): Promise<boolean>
  settle(key: string, outcome: "sent" | "uncertain" | "released"): Promise<boolean>
}

/**
 * Reserves, sends, settles, per item; counts by result. `held_by_another_run`: a second run met a reservation and sent nothing.
 * A settle that fails leaves the row `sending`, which the next plan counts as uncertain: never sent again, and said, not hidden
 * (`sent_not_recorded`, `not_released`). Every one-off mail to the imported customers goes through this.
 */
export const sendReserved = async <T extends K, K = T>(
  items: T[],
  keyOf: (item: K) => string,
  send: (item: T) => Promise<{ sent: boolean; reason?: string }>,
  reservations: ClosingReservations
): Promise<Record<string, number>> => {
  const out: Record<string, number> = {}
  const count = (key: string) => (out[key] = (out[key] ?? 0) + 1)
  const settled = async (key: string, outcome: "sent" | "uncertain" | "released") => {
    try {
      return await reservations.settle(key, outcome)
    } catch {
      return false
    }
  }
  for (const item of items) {
    const key = keyOf(item)
    if (!(await reservations.reserve(key))) {
      count("held_by_another_run")
      continue
    }
    const result = await send(item)
    if (result.sent) {
      count((await settled(key, "sent")) ? "sent" : "sent_not_recorded")
    } else if (result.reason === "send_uncertain") {
      await settled(key, "uncertain")
      count("send_uncertain")
    } else {
      count((await settled(key, "released")) ? (result.reason ?? "failed") : "not_released")
    }
  }
  return out
}

export const applyClosing = (
  plan: ClosingPlan,
  closesAt: string,
  send: ClosingSender,
  reservations: ClosingReservations
): Promise<Record<string, number>> => sendReserved(plan.eligible, closingKeyOf, (row) => send(row, closesAt), reservations)
