import { MedusaError } from "@medusajs/framework/utils"

/**
 * THE OLD SHOP'S CLOSING, ONCE (V1 K6, slice 3; plan v3 section 4, barracuda 74709 point 3). Who gets the closing mail: an IMPORTED
 * account (`metadata.unas_customer_id`) that is not blocked, has not been mailed yet (`unas_closing_mail_at`), and has no real
 * password identity (none, or only the forgotten-password placeholder): somebody who never signed in to the new shop.
 *
 * It runs ONLY with the lazy transfer switched OFF (barracuda): with it on, a customer signing in right then would race the mail.
 * `apply` repeats the plan's count and names the closing day; the mail goes only behind its own switch, and a customer is marked as
 * mailed only when the mail was sent or queued. No identity is made here: the mail leads to the forgot-password page, which makes it.
 */
export type ClosingCandidate = {
  id: string
  email: string
  name: string | null
  metadata: Record<string, unknown>
}

export type ClosingPlan = {
  eligible: ClosingCandidate[]
  counts: { imported: number; eligible: number; signed_in: number; blocked: number; already_mailed: number }
}

export const planClosing = async (
  imported: ClosingCandidate[],
  passwordIdentity: (entityId: string) => Promise<{ placeholder: boolean } | null>
): Promise<ClosingPlan> => {
  const counts = { imported: imported.length, eligible: 0, signed_in: 0, blocked: 0, already_mailed: 0 }
  const eligible: ClosingCandidate[] = []
  for (const c of imported) {
    if (c.metadata.unas_blocked === true) {
      counts.blocked++
      continue
    }
    if (typeof c.metadata.unas_closing_mail_at === "string") {
      counts.already_mailed++
      continue
    }
    // the stored and the lowercase spelling (barracuda on #1098): a verified account annotated by the import keeps the letter case
    // it signed up with, and its real password sits under that spelling
    let signedIn = false
    for (const spelling of new Set([c.email, c.email.toLowerCase()])) {
      const identity = await passwordIdentity(spelling)
      if (identity && !identity.placeholder) signedIn = true
    }
    if (signedIn) {
      counts.signed_in++
      continue
    }
    eligible.push(c)
    counts.eligible++
  }
  return { eligible, counts }
}

export type ClosingInput = { mode: "plan" } | { mode: "apply"; closes_at: string; confirm_count: number }

export const decodeClosingInput = (raw: string | null): ClosingInput => {
  if (!raw) return { mode: "plan" }
  let json: unknown
  try {
    json = JSON.parse(Buffer.from(raw, "base64").toString("utf8"))
  } catch {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "the input is not base64 of valid JSON")
  }
  const o = (json ?? {}) as Record<string, unknown>
  const mode = o.mode ?? "plan"
  if (mode === "plan") return { mode }
  if (mode !== "apply") throw new MedusaError(MedusaError.Types.INVALID_DATA, "mode must be plan or apply")
  const closes = typeof o.closes_at === "string" ? o.closes_at.trim() : ""
  if (!/^\d{4}-\d{2}-\d{2}$/.test(closes) || Number.isNaN(new Date(closes).getTime()))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "closes_at must be the closing day, YYYY-MM-DD")
  if (!Number.isInteger(o.confirm_count))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "apply needs confirm_count: the plan's eligible count")
  return { mode, closes_at: closes, confirm_count: o.confirm_count as number }
}

/** Why `apply` must not send, or null. */
export const closingRefusal = (
  input: Extract<ClosingInput, { mode: "apply" }>,
  plan: ClosingPlan,
  lazySwitchOn: boolean,
  mailSwitchOn: boolean
): string | null => {
  if (lazySwitchOn) return "ACROPORA_UNAS_LAZY_PASSWORD is on: switch the lazy transfer off before the closing mail (barracuda 74709)"
  if (!mailSwitchOn) return "ACROPORA_UNAS_CLOSING_MAIL is off: nothing would be sent"
  if (input.confirm_count !== plan.counts.eligible)
    return `the confirmation does not repeat the plan (eligible ${plan.counts.eligible})`
  return null
}

export type ClosingSender = (c: ClosingCandidate, closesAt: string) => Promise<{ sent: boolean; reason?: string }>
export type ClosingMarker = (c: ClosingCandidate, at: Date) => Promise<void>

/** Sends to each eligible customer; marks one as mailed only when the mail was sent or queued. Counts by result. */
export const applyClosing = async (
  plan: ClosingPlan,
  closesAt: string,
  send: ClosingSender,
  mark: ClosingMarker,
  now: Date = new Date()
): Promise<Record<string, number>> => {
  const out: Record<string, number> = {}
  for (const c of plan.eligible) {
    const result = await send(c, closesAt)
    const key = result.sent ? "sent" : (result.reason ?? "failed")
    out[key] = (out[key] ?? 0) + 1
    if (result.sent || result.reason === "queued") await mark(c, now)
  }
  return out
}
