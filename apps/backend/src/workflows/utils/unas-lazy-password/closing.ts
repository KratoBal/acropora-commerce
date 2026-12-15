import { MedusaError } from "@medusajs/framework/utils"

import type { UnasCustomerRow } from "../customer-import/unas-customers"

/**
 * THE OLD SHOP'S CLOSING MAIL, ONCE (V1 K6, slice 3). Balázs, 2026-12-15: the mail goes BEFORE the switch, to every registered UNAS
 * customer, and Brevo sends it. So the recipients are the UNAS export's rows (`scripts/unas-customers-export.py`, the same file the
 * customer import reads), not the shop's accounts: before the switch nobody is in the new shop yet.
 *
 * Who gets it: a row that is not blocked and was not mailed yet. Each mail sent is recorded under its own key (`closingKeyOf`), so a
 * second run never mails anybody twice. `apply` repeats the plan's count and names the closing day; it goes only when the mail can
 * go (`unasClosingReady`). A row is recorded only when Brevo took its mail.
 */
export type ClosingPlan = {
  eligible: UnasCustomerRow[]
  counts: { rows: number; row_problems: number; eligible: number; blocked: number; already_mailed: number }
}

export const closingKeyOf = (row: Pick<UnasCustomerRow, "unas_id">) => `unas-closing:unas:${row.unas_id}`

export const planClosing = async (
  rows: UnasCustomerRow[],
  rowProblems: number,
  alreadyMailed: (key: string) => Promise<boolean>
): Promise<ClosingPlan> => {
  const counts = { rows: rows.length, row_problems: rowProblems, eligible: 0, blocked: 0, already_mailed: 0 }
  const eligible: UnasCustomerRow[] = []
  for (const row of rows) {
    if (row.blocked) {
      counts.blocked++
      continue
    }
    if (await alreadyMailed(closingKeyOf(row))) {
      counts.already_mailed++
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

export const decodeClosingInput = (raw: string | null): ClosingInput => {
  if (!raw) throw new MedusaError(MedusaError.Types.INVALID_DATA, 'the input is base64 of {"mode":"plan","file":"/path/customers.json"}')
  let json: unknown
  try {
    json = JSON.parse(Buffer.from(raw, "base64").toString("utf8"))
  } catch {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "the input is not base64 of valid JSON")
  }
  const o = (json ?? {}) as Record<string, unknown>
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
export type ClosingRecorder = (row: UnasCustomerRow, key: string, at: Date) => Promise<void>

/**
 * Sends to each eligible row; records one as mailed only when Brevo took its mail. Counts by result. A record that fails after a sent
 * mail is counted apart (`sent_not_recorded`): that customer would be mailed again by a second run, so it is said, not hidden.
 */
export const applyClosing = async (
  plan: ClosingPlan,
  closesAt: string,
  send: ClosingSender,
  record: ClosingRecorder,
  now: () => Date = () => new Date()
): Promise<Record<string, number>> => {
  const out: Record<string, number> = {}
  const count = (key: string) => (out[key] = (out[key] ?? 0) + 1)
  for (const row of plan.eligible) {
    const result = await send(row, closesAt)
    if (!result.sent) {
      count(result.reason ?? "failed")
      continue
    }
    try {
      await record(row, closingKeyOf(row), now())
      count("sent")
    } catch {
      count("sent_not_recorded")
    }
  }
  return out
}
