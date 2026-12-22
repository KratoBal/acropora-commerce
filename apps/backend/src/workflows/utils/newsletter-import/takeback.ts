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
 * A row that signed up again carries another source, so it is not read at all. The delete itself asks again, in one statement,
 * whether the row is still confirmed and the import's: a run takes minutes, and somebody may leave meanwhile. Every row the Brevo
 * copy ever marked is taken off the list before it is deleted (a send that timed out may still have arrived, and a deleted row is
 * never synced again). The Brevo contact itself stays, outside the list.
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
  attempts: number
  synced_action: string | null
}

/** May this address be on the Brevo list? Sent, or tried: a failed or timed-out attempt does not say it did not arrive. */
export const mayBeOnList = (sync: TakebackSync): boolean => sync.synced_action === "upsert" || sync.attempts > 0 || !!sync.dead_at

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
  /** deletes the row only if it is STILL confirmed and the import's (one statement); `false` leaves it */
  remove(subscriberId: string, syncId: string | null): Promise<boolean>
  /** the Brevo copy gets the current state of a row that stayed although its address was taken off the list */
  mark(subscriberId: string): Promise<unknown>
}

export type TakebackResult =
  | { refused: string }
  | { deleted: number; removed_from_list: number; brevo_failed: number; kept_changed: number; counts: Record<TakebackStatus, number> }

/**
 * Plans AGAIN, refuses unless the confirmation is that plan's count, and refuses while the Brevo copy still has work on one of the
 * rows (a claimed one could put the address back after the removal). A row whose removal from the list fails is kept, counted, and
 * taken by the next run; a row that changed during the run is kept and counted too.
 */
export const applyTakeback = async (input: Extract<TakebackInput, { mode: "apply" }>, deps: TakebackDeps): Promise<TakebackResult> => {
  const plan = planTakeback(await deps.imported())
  if (input.confirm_delete !== plan.toDelete.length)
    return { refused: `the confirmation (${input.confirm_delete}) does not repeat the plan (${plan.toDelete.length} to delete)` }
  const syncs = new Map((await deps.syncs(plan.toDelete.map((r) => r.id))).map((s) => [s.subscriber_id, s]))
  const pending = [...syncs.values()].filter((s) => s.dirty_at && !s.dead_at).length
  if (deps.removeFromList && pending) return { refused: `${pending} rows still wait for the Brevo copy: run again when it has caught up` }
  const sent = [...syncs.values()].filter(mayBeOnList).length
  if (!deps.removeFromList && sent) return { refused: `${sent} addresses may be on the Brevo list, and the Brevo copy is not configured here` }

  let deleted = 0
  let removed = 0
  let failed = 0
  let kept = 0
  for (const row of plan.toDelete) {
    const sync = syncs.get(row.id)
    let offList = false
    if (deps.removeFromList && sync) {
      try {
        await deps.removeFromList(row.email)
        removed++
        offList = true
      } catch {
        failed++
        continue
      }
    }
    if (await deps.remove(row.id, sync?.id ?? null)) {
      deleted++
      continue
    }
    kept++
    if (offList) await deps.mark(row.id)
  }
  return { deleted, removed_from_list: removed, brevo_failed: failed, kept_changed: kept, counts: plan.counts }
}
