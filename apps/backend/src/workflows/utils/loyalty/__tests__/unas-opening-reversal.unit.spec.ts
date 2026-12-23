import type { LoyaltyOperations } from "../loyalty"
import type { LoyaltyEntryRow } from "../../../../modules/loyalty/service"
import { decodeOpeningInput, openingReference } from "../unas-opening-balance"
import {
  applyReversal,
  planReversal,
  reversalConfirmedBy,
  reversalReference,
  REVERSAL_ACTOR,
} from "../unas-opening-reversal"

/*
  WHAT TURNS THIS RED (the switchover plan's T3 rollback; acrobot 77786, 77808): a reversal that does not bring the opening back to the balance
  before it; a customer who spent since being written (or not listed); a second run writing twice; the plan writing anything (a sweep on the
  way, a row); a merged guest's balance read on the guest instead of the account; a reverse without the plan's exact confirmation.
*/
const ledger = (rows: Array<Pick<LoyaltyEntryRow, "customer_id" | "points"> & { reference?: string | null }>, merges: Record<string, string> = {}) => {
  const entries: LoyaltyEntryRow[] = rows.map(
    (r, i) => ({ id: `loyent_${i + 1}`, kind: "adjustment", order_id: null, reason: "x", actor: "t", created_at: new Date(), reference: null, ...r }) as LoyaltyEntryRow
  )
  const writes: string[] = []
  const balanceOf = async (id: string) => entries.filter((e) => e.customer_id === id).reduce((s, e) => s + e.points, 0)
  const ops: LoyaltyOperations = {
    customerExists: async () => true,
    balanceOf,
    recent: async () => [],
    findByReference: async (reference) => entries.find((e) => e.reference === reference) ?? null,
    addEntryChecked: async (input) => {
      const balance = await balanceOf(input.customer_id)
      if (balance + input.points < 0) return { status: "overdraw", balance }
      writes.push(`add:${input.customer_id}:${input.points}:${input.reference}`)
      const entry = { id: `loyent_${entries.length + 1}`, created_at: new Date(), order_id: null, ...input } as LoyaltyEntryRow
      entries.push(entry)
      return { status: "ok", entry }
    },
    mergedInto: async (id) => merges[id] ?? null,
    sweep: async (from, to) => {
      writes.push(`sweep:${from}:${to}`)
    },
  }
  return { ops, entries, writes, balanceOf }
}

const keys = (...ids: string[]) => ids.map((unas_id) => ({ unas_id }))

describe("planReversal", () => {
  it("names each row: not applied, to reverse, spent since (overdraw, with the balance), already reversed; and writes nothing", async () => {
    const { ops, writes } = ledger([
      { customer_id: "cus_a", points: 500, reference: openingReference("1") },
      { customer_id: "cus_b", points: 300, reference: openingReference("2") },
      { customer_id: "cus_b", points: -100, reference: null },
      { customer_id: "cus_c", points: 80, reference: openingReference("3") },
      { customer_id: "cus_c", points: -80, reference: reversalReference("3") },
    ])
    const plan = await planReversal(keys("1", "2", "3", "4"), ops)
    expect(plan.items.map((i) => [i.unas_id, i.status, i.points, i.balance])).toEqual([
      ["1", "to_reverse", 500, 500],
      ["2", "overdraw", 300, 200],
      ["3", "already_reversed", 80, null],
      ["4", "not_applied", 0, null],
    ])
    expect(plan.counts).toEqual({ not_applied: 1, already_reversed: 1, to_reverse: 1, overdraw: 1 })
    expect([plan.reversals, plan.reversal_points]).toEqual([1, 500])
    expect(writes).toEqual([])
  })

  it("reads a merged guest's balance on the account it was merged into, without sweeping", async () => {
    const { ops, writes } = ledger(
      [
        { customer_id: "cus_guest", points: 200, reference: openingReference("7") },
        { customer_id: "cus_account", points: 250, reference: null },
      ],
      { cus_guest: "cus_account" }
    )
    const plan = await planReversal(keys("7"), ops)
    expect(plan.items[0]).toMatchObject({ status: "to_reverse", balance: 250, customer_id: "cus_guest" })
    expect(writes).toEqual([])
  })
})

describe("applyReversal", () => {
  it("brings the opening back to the balance before it, one opposite row under the reversal key, by the system actor; a second run writes nothing", async () => {
    const { ops, entries, balanceOf } = ledger([
      { customer_id: "cus_a", points: 40, reference: null },
      { customer_id: "cus_a", points: 500, reference: openingReference("1") },
    ])
    const outcome = await applyReversal(await planReversal(keys("1"), ops), ops)
    expect(outcome).toEqual({ created: 1, replayed: 0, refused: [], failed: [] })
    expect(await balanceOf("cus_a")).toBe(40)
    const row = entries.find((e) => e.reference === reversalReference("1"))
    expect(row).toMatchObject({ points: -500, kind: "adjustment", actor: REVERSAL_ACTOR })
    const again = await applyReversal(await planReversal(keys("1"), ops), ops)
    expect(again).toEqual({ created: 0, replayed: 0, refused: [], failed: [] })
    expect(entries.filter((e) => e.reference === reversalReference("1"))).toHaveLength(1)
  })

  it("does not write a customer who spent since the plan: the ledger refuses it and the row is named", async () => {
    const { ops, entries } = ledger([{ customer_id: "cus_a", points: 500, reference: openingReference("1") }])
    const plan = await planReversal(keys("1"), ops)
    entries.push({ id: "spent", customer_id: "cus_a", points: -100, kind: "redemption", order_id: null, reason: "x", actor: "t", created_at: new Date(), reference: null } as LoyaltyEntryRow)
    expect(await applyReversal(plan, ops)).toEqual({ created: 0, replayed: 0, refused: [{ unas_id: "1", why: "overdraw" }], failed: [] })
  })
})

describe("the reverse input and its confirmation", () => {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64")

  it("reads reverse-plan and reverse; reverse needs both confirmations", () => {
    expect(decodeOpeningInput(b64({ mode: "reverse-plan", file: "/f.json" }))).toEqual({ mode: "reverse-plan", file: "/f.json" })
    expect(decodeOpeningInput(b64({ mode: "reverse", file: "/f.json", confirm_reversals: 2, confirm_points: 700 }))).toEqual({
      mode: "reverse",
      file: "/f.json",
      confirm_reversals: 2,
      confirm_points: 700,
    })
    expect(() => decodeOpeningInput(b64({ mode: "reverse", file: "/f.json", confirm_reversals: 2 }))).toThrow(/confirm_reversals and confirm_points/)
    expect(() => decodeOpeningInput(b64({ mode: "undo", file: "/f.json" }))).toThrow(/mode must be/)
  })

  it("a reverse runs only on the exact count and sum of the plan", () => {
    const plan = { reversals: 2, reversal_points: 700 }
    expect(reversalConfirmedBy({ mode: "reverse", confirm_reversals: 2, confirm_points: 700 }, plan)).toBe(true)
    expect(reversalConfirmedBy({ mode: "reverse", confirm_reversals: 2, confirm_points: 699 }, plan)).toBe(false)
    expect(reversalConfirmedBy({ mode: "reverse-plan" }, plan)).toBe(false)
  })
})
