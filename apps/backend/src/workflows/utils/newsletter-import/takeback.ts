import { MedusaError } from "@medusajs/framework/utils"

import { IMPORT_CONSENT_VERSION } from "./mailchimp-export"

/**
 * THE NEWSLETTER LOAD TAKEN BACK. Pure rules; `rollback-newsletter-import.ts` reads and writes the shop.
 *
 *   to_delete     a confirmed row, still with the import's consent
 *   left          unsubscribed, however it got there (the export, the link, Brevo, account deletion): NEVER deleted, because a
 *                 later load from an older export would sign the person up again
 *   changed       anything else (another consent on the row): not the import's any more
 *
 * A row that signed up again carries another source, so it is not read at all. An address the Brevo copy sent is taken off the
 * list before its row is deleted: a deleted row is never synced again. The Brevo contact itself stays, outside the list.
 */
export type TakebackRow = {
  id: string
  email: string
  status: string
  consent_version: string
}

export type TakebackSync = {
  id: string
  subscriber_id: string
  dirty_at: Date | string | null
  dead_at: Date | string | null
  synced_action: string | null
}

export type TakebackStatus = "to_delete" | "left" | "changed"

export const takebackStatus = (row: TakebackRow): TakebackStatus => {
  if (row.status === "unsubscribed") return "left"
  return row.status === "confirmed" && row.consent_version === IMPORT_CONSENT_VERSION ? "to_delete" : "changed"
}

export const planTakeback = (rows: TakebackRow[]) => {
  const counts: Record<TakebackStatus, number> = { to_delete: 0, left: 0, changed: 0 }
  const toDelete: TakebackRow[] = []
  for (const row of rows) {
    const status = takebackStatus(row)
    counts[status]++
    if (status === "to_delete") toDelete.push(row)
  }
  return { counts, toDelete }
}

export type TakebackInput = { mode: "plan" } | { mode: "apply"; confirm_delete: number }

/** The input: base64 of `{"mode":"plan"}` or `{"mode":"apply","confirm_delete":N}`. */
export const decodeTakebackInput = (raw: string | null): TakebackInput => {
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
  if (mode === "plan") return { mode }
  if (!Number.isInteger(o.confirm_delete)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "apply needs confirm_delete: the plan's to_delete count")
  return { mode, confirm_delete: o.confirm_delete as number }
}

export type TakebackDeps = {
  /** every row the load's source still holds */
  imported(): Promise<TakebackRow[]>
  syncs(subscriberIds: string[]): Promise<TakebackSync[]>
  /** takes the address off the Brevo list; `null` when the Brevo copy is not configured here */
  removeFromList: ((email: string) => Promise<void>) | null
  remove(subscriberId: string, syncId: string | null): Promise<void>
}

export type TakebackResult =
  | { refused: string }
  | { deleted: number; removed_from_list: number; brevo_failed: number; counts: Record<TakebackStatus, number> }

/**
 * Plans AGAIN, refuses unless the confirmation is that plan's count, and refuses while the Brevo copy still has work on one of the
 * rows (a claimed one could put the address back after the removal). A row whose removal from the list fails is kept, counted, and
 * taken by the next run.
 */
export const applyTakeback = async (input: Extract<TakebackInput, { mode: "apply" }>, deps: TakebackDeps): Promise<TakebackResult> => {
  const plan = planTakeback(await deps.imported())
  if (input.confirm_delete !== plan.toDelete.length)
    return { refused: `the confirmation (${input.confirm_delete}) does not repeat the plan (${plan.toDelete.length} to delete)` }
  const syncs = new Map((await deps.syncs(plan.toDelete.map((r) => r.id))).map((s) => [s.subscriber_id, s]))
  const pending = [...syncs.values()].filter((s) => s.dirty_at && !s.dead_at).length
  if (deps.removeFromList && pending) return { refused: `${pending} rows still wait for the Brevo copy: run again when it has caught up` }
  const sent = [...syncs.values()].filter((s) => s.synced_action === "upsert").length
  if (!deps.removeFromList && sent) return { refused: `${sent} addresses were sent to Brevo, and the Brevo copy is not configured here` }

  let deleted = 0
  let removed = 0
  let failed = 0
  for (const row of plan.toDelete) {
    const sync = syncs.get(row.id)
    if (deps.removeFromList && sync?.synced_action === "upsert") {
      try {
        await deps.removeFromList(row.email)
        removed++
      } catch {
        failed++
        continue
      }
    }
    await deps.remove(row.id, sync?.id ?? null)
    deleted++
  }
  return { deleted, removed_from_list: removed, brevo_failed: failed, counts: plan.counts }
}
