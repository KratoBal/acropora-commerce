import { IMPORT_CONSENT_VERSION } from "../mailchimp-export"
import { type TakebackRow, type TakebackSync, applyTakeback, decodeTakebackInput, planTakeback } from "../takeback"

/*
  WHAT TURNS THIS RED: any leaving deleted, also one that arrives during the run (a later load from an older export would sign the person up again), a row with another
  consent deleted, an apply whose count does not repeat the plan, a delete while the Brevo copy still has work, an address left on
  the list while its row is deleted, a row deleted although its removal from the list failed, or a row whose send was
  only tried (timed out, dead) deleted with its address left on the list.
*/
const row = (id: string, o: Partial<TakebackRow> = {}): TakebackRow => ({
  id,
  email: `${id}@example.test`,
  status: "confirmed",
  consent_version: IMPORT_CONSENT_VERSION,
  ...o,
})
const sync = (subscriber_id: string, o: Partial<TakebackSync> = {}): TakebackSync => ({
  id: `sync_${subscriber_id}`,
  subscriber_id,
  dirty_at: null,
  dead_at: null,
  attempts: 0,
  synced_action: "upsert",
  ...o,
})

const ROWS = [
  row("sent"),
  row("fresh"),
  row("blocked", { status: "unsubscribed" }),
  row("link", { status: "unsubscribed", consent_version: "footer-v2" }),
  row("other", { consent_version: "footer-v2" }),
]

const shop = (syncs: TakebackSync[], o: { client?: boolean; failing?: string[]; leavesMeanwhile?: string[] } = {}) => {
  const removed: [string, string | null][] = []
  const offList: string[] = []
  const marked: string[] = []
  // the shop's state as the conditional delete sees it: who is still confirmed and the import's
  const changed = new Set<string>()
  const deps = {
    imported: async () => ROWS,
    syncs: async (ids: string[]) => syncs.filter((s) => ids.includes(s.subscriber_id)),
    removeFromList:
      o.client === false
        ? null
        : async (email: string) => {
            if (o.failing?.includes(email)) throw new Error("brevo")
            offList.push(email)
            for (const id of o.leavesMeanwhile ?? []) changed.add(id)
          },
    remove: async (id: string, syncId: string | null) => {
      if (changed.has(id)) return false
      removed.push([id, syncId])
      return true
    },
    mark: async (id: string) => marked.push(id),
  }
  return { deps, removed, offList, marked }
}

const apply = (n: number) => ({ mode: "apply" as const, confirm_delete: n })

describe("planTakeback", () => {
  it("only the confirmed rows the import wrote; every leaving is kept", () => {
    const plan = planTakeback(ROWS)
    expect(plan.counts).toEqual({ to_delete: 2, left: 2, changed: 1 })
    expect(plan.toDelete.map((r) => r.id)).toEqual(["sent", "fresh"])
  })
})

describe("applyTakeback", () => {
  it("takes the sent address off the list, then deletes the two rows with their sync", async () => {
    const { deps, removed, offList } = shop([sync("sent"), sync("link")])
    expect(await applyTakeback(apply(2), deps)).toEqual({
      deleted: 2,
      removed_from_list: 1,
      brevo_failed: 0,
      kept_changed: 0,
      counts: { to_delete: 2, left: 2, changed: 1 },
    })
    expect(offList).toEqual(["sent@example.test"])
    expect(removed).toEqual([
      ["sent", "sync_sent"],
      ["fresh", null],
    ])
  })

  it("writes nothing when the count differs, or the Brevo copy still has work on a row", async () => {
    const wrong = shop([sync("sent")])
    expect(await applyTakeback(apply(5), wrong.deps)).toEqual({ refused: "the confirmation (5) does not repeat the plan (2 to delete)" })
    const busy = shop([sync("sent", { dirty_at: "2026-12-23T00:00:00Z" })])
    expect(await applyTakeback(apply(2), busy.deps)).toEqual({ refused: expect.stringContaining("still wait") })
    expect([...wrong.removed, ...busy.removed]).toEqual([])
  })

  it("with the Brevo copy not configured: refuses when an address was sent, deletes when none was", async () => {
    const sent = shop([sync("sent")], { client: false })
    expect(await applyTakeback(apply(2), sent.deps)).toEqual({ refused: expect.stringContaining("not configured") })
    expect(sent.removed).toEqual([])
    const never = shop([sync("sent", { dirty_at: "2026-12-23T00:00:00Z", synced_action: null })], { client: false })
    expect(await applyTakeback(apply(2), never.deps)).toMatchObject({ deleted: 2, removed_from_list: 0 })
  })

  it("keeps the row whose removal from the list failed, and counts it", async () => {
    const { deps, removed } = shop([sync("sent")], { failing: ["sent@example.test"] })
    expect(await applyTakeback(apply(2), deps)).toMatchObject({ deleted: 1, removed_from_list: 0, brevo_failed: 1 })
    expect(removed).toEqual([["fresh", null]])
  })
})

describe("applyTakeback, what happens during and before the run", () => {
  it("keeps a row that left while another was being taken off the list", async () => {
    const { deps, removed, marked } = shop([sync("sent")], { leavesMeanwhile: ["fresh"] })
    expect(await applyTakeback(apply(2), deps)).toMatchObject({ deleted: 1, kept_changed: 1 })
    expect(removed).toEqual([["sent", "sync_sent"]])
    expect(marked).toEqual([])
  })

  it("marks a row again that stayed although its address was taken off the list", async () => {
    const { deps, removed, offList, marked } = shop([sync("sent")], { leavesMeanwhile: ["sent"] })
    expect(await applyTakeback(apply(2), deps)).toMatchObject({ deleted: 1, removed_from_list: 1, kept_changed: 1 })
    expect(offList).toEqual(["sent@example.test"])
    expect(marked).toEqual(["sent"])
    expect(removed).toEqual([["fresh", null]])
  })

  it("takes a tried or dead send off the list too, and without Brevo does not call it unsent", async () => {
    const tried = [
      sync("sent", { synced_action: null, attempts: 8, dead_at: "2026-12-23T00:00:00Z", dirty_at: "2026-12-23T00:00:00Z" }),
      sync("fresh", { synced_action: null, attempts: 1 }),
    ]
    const on = shop(tried)
    expect(await applyTakeback(apply(2), on.deps)).toMatchObject({ deleted: 2, removed_from_list: 2 })
    expect(on.offList).toEqual(["sent@example.test", "fresh@example.test"])
    const off = shop(tried, { client: false })
    expect(await applyTakeback(apply(2), off.deps)).toEqual({ refused: expect.stringContaining("2 addresses may be on the Brevo list") })
    expect(off.removed).toEqual([])
  })
})

describe("decodeTakebackInput", () => {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64")

  it("plan by default; apply needs the count", () => {
    expect(decodeTakebackInput(b64({}))).toEqual({ mode: "plan" })
    expect(decodeTakebackInput(b64({ mode: "apply", confirm_delete: 3 }))).toEqual({ mode: "apply", confirm_delete: 3 })
    expect(() => decodeTakebackInput(b64({ mode: "apply" }))).toThrow("confirm_delete")
    expect(() => decodeTakebackInput(b64({ mode: "delete" }))).toThrow("plan or apply")
    expect(() => decodeTakebackInput(null)).toThrow("no input")
  })
})
