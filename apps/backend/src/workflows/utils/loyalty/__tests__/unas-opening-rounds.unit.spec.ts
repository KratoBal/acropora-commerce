import type { LoyaltyEntryRow } from "../../../../modules/loyalty/service"
import { REFERENCE_MAX } from "../../../../modules/loyalty/types"
import type { LoyaltyOperations } from "../loyalty"
import { type OpeningOperations, applyOpening, parseBalanceRows, planOpening } from "../unas-opening-balance"
import { applyReversal, planReversal } from "../unas-opening-reversal"
import { MAX_ROUNDS, openingReference, openingRoundOf, reversalReference } from "../unas-opening-rounds"

/*
  A SECOND SWITCHOVER AFTER A REVERSED FIRST ONE (acrobot 78016, on barracuda 78012). WHAT TURNS THIS RED: a customer whose opening was taken
  back getting nothing again (`already_applied` or `changed_since`); a second credit while an opening stands, in any round; the second round written
  under a key of the first; the second round not reversible, or its reversal taking the first round's points; the first round's keys changing.
*/
/** One ledger both ways write to, with the real unique key: a second row under a stored key throws, as the index does. */
const shop = () => {
  const entries: LoyaltyEntryRow[] = []
  const balanceOf = async (id: string) => entries.filter((e) => e.customer_id === id).reduce((sum, e) => sum + e.points, 0)
  const ledger: LoyaltyOperations = {
    customerExists: async () => true,
    balanceOf,
    recent: async () => [],
    findByReference: async (reference) => entries.find((e) => e.reference === reference) ?? null,
    addEntryChecked: async (input) => {
      if (entries.some((e) => e.reference === input.reference)) throw new Error("duplicate key")
      const balance = await balanceOf(input.customer_id)
      if (balance + input.points < 0) return { status: "overdraw", balance }
      const entry = { id: `loyent_${entries.length + 1}`, created_at: new Date(), order_id: null, ...input } as LoyaltyEntryRow
      entries.push(entry)
      return { status: "ok", entry }
    },
    mergedInto: async () => null,
    sweep: async () => {},
  }
  const planOps: OpeningOperations = {
    customersByEmail: async () =>
      new Map([["a@x.hu", [{ id: "cus_a", has_account: true, merged_into: null, unas_customer_id: "1", unas_identity: "imported" }]]]),
    findByReference: ledger.findByReference,
  }
  const plan = (balance: number) => planOpening([{ unas_id: "1", email: "a@x.hu", balance }], planOps)
  return {
    entries,
    balanceOf,
    plan,
    apply: async (balance: number) => applyOpening(await plan(balance), ledger),
    reversePlan: () => planReversal([{ unas_id: "1" }], ledger),
    reverse: async () => applyReversal(await planReversal([{ unas_id: "1" }], ledger), ledger),
    spend: (points: number) =>
      void entries.push({ id: "spent", customer_id: "cus_a", points: -points, kind: "redemption", order_id: null, reason: "x", actor: "t", created_at: new Date(), reference: null } as LoyaltyEntryRow),
  }
}

it("the first round keeps the keys the imports so far wrote; a later one never meets them", () => {
  expect([openingReference("7"), reversalReference("7")]).toEqual(["unas-nyito:7", "unas-nyito-vissza:7"])
  expect([openingReference("7", 2), reversalReference("7", 2)]).toEqual(["unas-nyito:7:2", "unas-nyito-vissza:7:2"])
})

describe("credit, take back, credit again", () => {
  it("credits the customer again with that day's balance, once, and says so in the plan", async () => {
    const { apply, reverse, plan, balanceOf, entries } = shop()
    expect(await apply(500)).toMatchObject({ created: 1 })
    expect((await plan(500)).repeat_credits).toBe(0)
    expect(await reverse()).toMatchObject({ created: 1 })
    expect(await balanceOf("cus_a")).toBe(0)

    // the old shop went on: the balance is another one by the second switchover
    const again = await plan(620)
    expect(again).toMatchObject({ credits: 1, credit_points: 620, repeat_credits: 1 })
    expect(await apply(620)).toEqual({ created: 1, replayed: 0, refused: [], failed: [] })
    expect(await balanceOf("cus_a")).toBe(620)

    // no double credit, neither with the same balance nor with a moved one
    expect((await plan(620)).items[0]).toMatchObject({ status: "already_applied", points: 0 })
    expect((await plan(700)).items[0]).toMatchObject({ status: "changed_since", points: 0 })
    expect(await apply(620)).toMatchObject({ created: 0 })
    expect(await apply(700)).toMatchObject({ created: 0 })
    expect(entries.map((e) => [e.reference, e.points])).toEqual([
      ["unas-nyito:1", 500],
      ["unas-nyito-vissza:1", -500],
      ["unas-nyito:1:2", 620],
    ])
  })

  it("credits again with the SAME balance too", async () => {
    const { apply, reverse, balanceOf } = shop()
    await apply(500)
    await reverse()
    expect(await apply(500)).toMatchObject({ created: 1 })
    expect(await balanceOf("cus_a")).toBe(500)
  })

  it("takes the second round back with its own points, once, and a third round follows", async () => {
    const { apply, reverse, reversePlan, balanceOf, entries } = shop()
    await apply(500)
    await reverse()
    await apply(620)
    expect(await reversePlan()).toMatchObject({ reversals: 1, reversal_points: 620 })
    expect(await reverse()).toMatchObject({ created: 1 })
    expect(await balanceOf("cus_a")).toBe(0)
    expect((await reversePlan()).counts).toMatchObject({ already_reversed: 1, to_reverse: 0 })
    expect(await reverse()).toMatchObject({ created: 0 })
    expect(await apply(10)).toMatchObject({ created: 1 })
    expect(entries.map((e) => e.reference).slice(3)).toEqual(["unas-nyito-vissza:1:2", "unas-nyito:1:3"])
  })

  it("does not credit again a customer whose opening could NOT be taken back (spent since): it still stands", async () => {
    const { apply, reverse, spend, plan, balanceOf } = shop()
    await apply(500)
    spend(100)
    expect(await reverse()).toMatchObject({ created: 0 })
    expect((await plan(620)).items[0]).toMatchObject({ status: "changed_since", points: 0 })
    expect(await apply(620)).toMatchObject({ created: 0 })
    expect(await balanceOf("cus_a")).toBe(400)
  })

  it("one plan written twice stores one row: the round is the plan's, not counted again at the write", async () => {
    const { apply, reverse, plan, entries } = shop()
    await apply(500)
    await reverse()
    const stale = await plan(620)
    await apply(620)
    const ledger = { customerExists: async () => true, balanceOf: async () => 620, mergedInto: async () => null, sweep: async () => {}, findByReference: async (r: string) => entries.find((e) => e.reference === r) ?? null } as unknown as LoyaltyOperations
    expect(await applyOpening(stale, ledger)).toEqual({ created: 0, replayed: 1, refused: [], failed: [] })
    expect(entries).toHaveLength(3)
  })
})

it("stops when a customer's openings were taken back beyond any real number of rounds, instead of guessing", async () => {
  await expect(openingRoundOf(async () => ({}) as LoyaltyEntryRow, "1")).rejects.toThrow(/taken back 20 times/)
})

it("an id whose longest key would not fit the ledger's column is refused with the file, not at the write", () => {
  const longest = REFERENCE_MAX - reversalReference("", MAX_ROUNDS).length
  const row = (length: number) => [{ unas_id: "1".repeat(length), email: "a@x.hu", balance: 1 }]
  expect(parseBalanceRows(row(longest)).problems).toEqual([])
  expect(parseBalanceRows(row(longest + 1)).problems).toHaveLength(1)
})
