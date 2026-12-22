import type { LoyaltyEntryRow } from "../../../../modules/loyalty/service"
import type { LoyaltyOperations } from "../loyalty"
import {
  type OpeningCustomer,
  type OpeningOperations,
  type UnasBalanceRow,
  OPENING_ACTOR,
  applyOpening,
  confirmedBy,
  decodeOpeningInput,
  maskedEmail,
  openingReference,
  parseBalanceRows,
  planOpening,
  pointsOf,
} from "../unas-opening-balance"

const row = (unas_id: string, email: string, balance: number): UnasBalanceRow => ({ unas_id, email, balance })
// `unasId`: the UNAS customer the record is PROVEN to be (the migration's `imported` tie); without it the record has no proof (see `identityProven`)
const account = (id: string, unasId: string | null = null, identity = "imported"): OpeningCustomer => ({
  id,
  has_account: true,
  merged_into: null,
  unas_customer_id: unasId,
  unas_identity: unasId ? identity : null,
})
const guest = (id: string, merged_into: string | null = null, unasId: string | null = null): OpeningCustomer => ({
  id,
  has_account: false,
  merged_into,
  unas_customer_id: unasId,
  unas_identity: unasId ? "imported" : null,
})

const stored = (points: number, reference: string): LoyaltyEntryRow =>
  ({ id: "loyent_1", customer_id: "cus_1", kind: "adjustment", points, order_id: null, reference, reason: "r", actor: "a", created_at: new Date() }) as LoyaltyEntryRow

const asked: string[] = []
const opsOf = (customers: Record<string, OpeningCustomer[]>, storedRows: LoyaltyEntryRow[] = [], verifiedCustomers?: string[]): OpeningOperations => ({
  // `verifiedCustomers` undefined = the caller cannot answer (the operation is absent), [] = it answered "none"
  ...(verifiedCustomers ? { emailVerified: async (id: string) => verifiedCustomers.includes(id) } : {}),
  customersByEmail: async (spellings) => {
    asked.push(...spellings)
    return new Map(spellings.map((e) => e.toLowerCase()).filter((e) => customers[e]).map((e) => [e, customers[e]]))
  },
  findByReference: async (reference) => storedRows.find((r) => r.reference === reference) ?? null,
})

describe("parseBalanceRows", () => {
  it("keeps the usable rows and names the others by position, never by content", () => {
    const { rows, problems } = parseBalanceRows([
      { unas_id: "101", email: " A@B.hu ", balance: 12.5 },
      { unas_id: "x1", email: "c@d.hu", balance: 1 },
      { unas_id: "103", email: "nem-cim", balance: 1 },
      { unas_id: "104", email: "e@f.hu", balance: "7" },
      null,
    ])
    expect(rows).toEqual([{ unas_id: "101", email: "a@b.hu", email_as_written: "A@B.hu", balance: 12.5 }])
    expect(problems.map((p) => p.index)).toEqual([1, 2, 3, 4])
    expect(JSON.stringify(problems)).not.toMatch(/c@d\.hu|nem-cim|e@f\.hu/)
  })

  it("refuses a file that is not an array", () => {
    expect(parseBalanceRows({}).problems).toHaveLength(1)
  })
})

describe("pointsOf and maskedEmail", () => {
  it("rounds a fractional balance UP and leaves a whole one", () => {
    expect([pointsOf(12), pointsOf(12.01), pointsOf(12.5), pointsOf(0.2)]).toEqual([12, 13, 13, 1])
  })

  it("prints the first letter and the domain only", () => {
    expect(maskedEmail("kovacs.anna@example.hu")).toBe("k***@example.hu")
    expect(maskedEmail("kovacs.anna@example.hu")).not.toContain("anna")
  })
})

describe("planOpening: an address is not an identity (barracuda 74710)", () => {
  it("credits only a record whose UNAS tie is THIS customer's and came from a verified identity", async () => {
    const rows = [row("1", "a@x.hu", 10), row("2", "b@x.hu", 10), row("3", "c@x.hu", 10), row("4", "d@x.hu", 10), row("5", "e@x.hu", 10), row("6", "f@x.hu", 10), row("7", "g@x.hu", 10)]
    const plan = await planOpening(
      rows,
      opsOf({
        "a@x.hu": [account("cus_imported", "1", "imported")],
        "b@x.hu": [account("cus_verified", "2", "verified")],
        // marked verified, but the SERVER has no verification of the address: a forged or stale marker
        "g@x.hu": [account("cus_forged", "7", "verified")],
        // registered in the shop first, the migration only wrote the id on it: a stranger may hold it
        "c@x.hu": [account("cus_attached", "3", "attached")],
        // a pre-registered account the migration never tied at all
        "d@x.hu": [account("cus_stranger")],
        // tied to ANOTHER UNAS customer than the row's
        "e@x.hu": [account("cus_other", "99", "imported")],
        // a guest with no proof: registering later would merge it into a stranger's account
        "f@x.hu": [guest("cus_guest")],
      }, [], ["cus_verified"]),
    )
    expect(plan.items.map((i) => i.status)).toEqual(["to_credit", "to_credit", "unverified_account", "unverified_account", "unverified_account", "unverified_account", "unverified_account"])
    expect(plan.credits).toBe(2)
    expect(plan.counts.unverified_account).toBe(5)
    // the unproven ones are named with their record, but get no points: a human decides
    expect(plan.items[3]).toMatchObject({ status: "unverified_account", points: 0, customer_id: "cus_stranger" })
    expect(Object.values(plan.counts).reduce((a, b) => a + b, 0)).toBe(rows.length)
  })

  it("a `verified` marker without the server's verification record is no proof, and a caller that cannot answer never proves one (fail closed); `imported` needs no such record", async () => {
    const rows = [row("2", "b@x.hu", 10), row("1", "a@x.hu", 10)]
    const customers = { "b@x.hu": [account("cus_v", "2", "verified")], "a@x.hu": [account("cus_i", "1", "imported")] }
    const none = await planOpening(rows, opsOf(customers, [], []))
    expect(none.items.map((i) => i.status)).toEqual(["unverified_account", "to_credit"])
    const cannotAnswer = await planOpening(rows, opsOf(customers))
    expect(cannotAnswer.items.map((i) => i.status)).toEqual(["unverified_account", "to_credit"])
    const verified = await planOpening(rows, opsOf(customers, [], ["cus_v"]))
    expect(verified.items.map((i) => i.status)).toEqual(["to_credit", "to_credit"])
  })

  it("an apply never credits an unverified account", async () => {
    const plan = await planOpening([row("1", "a@x.hu", 10)], opsOf({ "a@x.hu": [account("cus_stranger")] }))
    const calls: string[] = []
    const ops = { findByReference: async () => null, createEntry: async () => void calls.push("create") } as unknown as LoyaltyOperations
    const outcome = await applyOpening(plan, ops)
    expect(outcome).toEqual({ created: 0, replayed: 0, refused: [], failed: [] })
    expect(calls).toEqual([])
  })
})

describe("planOpening", () => {
  it("gives every row exactly one status, and the counts add up to the rows", async () => {
    const rows = [
      row("1", "a@x.hu", 100),
      row("2", "b@x.hu", 0),
      row("3", "c@x.hu", -5),
      row("4", "d@x.hu", 50),
      row("5", "e@x.hu", 30),
      row("6", "e@x.hu", 20),
      row("7", "f@x.hu", 10.5),
    ]
    const plan = await planOpening(rows, opsOf({ "a@x.hu": [account("cus_a", "1")], "e@x.hu": [account("cus_e")], "f@x.hu": [guest("cus_f", null, "7")] }))
    expect(plan.items.map((i) => i.status)).toEqual(["to_credit", "zero", "negative", "unpaired", "ambiguous_email", "ambiguous_email", "to_credit"])
    expect(Object.values(plan.counts).reduce((a, b) => a + b, 0)).toBe(rows.length)
    expect(plan.credits).toBe(2)
    expect(plan.credit_points).toBe(100 + 11)
  })

  it("prefers the account over a guest on the same address, and skips a guest merged into an account", async () => {
    const both = await planOpening([row("1", "a@x.hu", 5)], opsOf({ "a@x.hu": [guest("cus_g"), account("cus_acc", "1")] }))
    expect(both.items[0].customer_id).toBe("cus_acc")
    const merged = await planOpening([row("2", "b@x.hu", 5)], opsOf({ "b@x.hu": [guest("cus_old", "cus_new")] }))
    expect(merged.items[0].status).toBe("unpaired")
  })

  it("two records of the same kind on one address (two spellings) are listed, not guessed: the points are not credited", async () => {
    const twoGuests = await planOpening([row("1", "a@x.hu", 5)], opsOf({ "a@x.hu": [guest("cus_g1"), guest("cus_g2")] }))
    expect(twoGuests.items[0]).toMatchObject({ status: "ambiguous_customer", customer_id: null, points: 0 })
    const twoAccounts = await planOpening([row("2", "b@x.hu", 5)], opsOf({ "b@x.hu": [account("cus_a1"), account("cus_a2")] }))
    expect(twoAccounts.items[0].status).toBe("ambiguous_customer")
    // an account decides over several guests
    const accountWins = await planOpening([row("3", "c@x.hu", 5)], opsOf({ "c@x.hu": [guest("cus_g1"), guest("cus_g2"), account("cus_acc", "3")] }))
    expect(accountWins.items[0]).toMatchObject({ status: "to_credit", customer_id: "cus_acc" })
    // a merged guest does not make a single live guest ambiguous
    const mergedAside = await planOpening([row("4", "d@x.hu", 5)], opsOf({ "d@x.hu": [guest("cus_old", "cus_new"), guest("cus_live", null, "4")] }))
    expect(mergedAside.items[0]).toMatchObject({ status: "to_credit", customer_id: "cus_live" })
    expect(twoGuests.counts.ambiguous_customer).toBe(1)
  })

  it("a key already stored: the same points is applied already, other points means the UNAS balance moved", async () => {
    const ops = opsOf({ "a@x.hu": [account("cus_a", "1")], "b@x.hu": [account("cus_b", "2")] }, [stored(100, openingReference("1")), stored(40, openingReference("2"))])
    const plan = await planOpening([row("1", "a@x.hu", 100), row("2", "b@x.hu", 60)], ops)
    expect(plan.items.map((i) => i.status)).toEqual(["already_applied", "changed_since"])
    expect(plan.credits).toBe(0)
    expect(plan.credit_points).toBe(0)
  })

  it("asks the shop for the address as the UNAS wrote it AND lower-cased, and pairs a capitalised one", async () => {
    asked.length = 0
    const { rows } = parseBalanceRows([{ unas_id: "9", email: "Anna@Example.hu", balance: 5 }])
    const plan = await planOpening(rows, opsOf({ "anna@example.hu": [account("cus_anna", "9")] }))
    expect(asked.sort()).toEqual(["Anna@Example.hu", "anna@example.hu"])
    expect(plan.items[0]).toMatchObject({ status: "to_credit", customer_id: "cus_anna" })
  })

  it("two UNAS accounts on one address where only one has a balance is not ambiguous", async () => {
    const plan = await planOpening([row("1", "a@x.hu", 70), row("2", "a@x.hu", 0)], opsOf({ "a@x.hu": [account("cus_a", "1")] }))
    expect(plan.items.map((i) => i.status)).toEqual(["to_credit", "zero"])
  })
})

const fakeLedger = () => {
  const entries: LoyaltyEntryRow[] = []
  const failFor = new Set<string>()
  const ops: LoyaltyOperations = {
    customerExists: async () => true,
    balanceOf: async (id) => entries.filter((e) => e.customer_id === id).reduce((s, e) => s + e.points, 0),
    recent: async () => [],
    findByReference: async (reference) => entries.find((e) => e.reference === reference) ?? null,
    addEntryChecked: async (input) => {
      if (failFor.has(input.reference ?? "")) throw new Error("db down")
      const entry = { id: `loyent_${entries.length + 1}`, created_at: new Date(), order_id: null, ...input } as LoyaltyEntryRow
      entries.push(entry)
      return { status: "ok", entry }
    },
    mergedInto: async () => null,
    sweep: async () => undefined,
  }
  return { ops, entries, failFor }
}

describe("applyOpening", () => {
  const plan = () =>
    planOpening([row("1", "a@x.hu", 100), row("2", "b@x.hu", 30.2)], opsOf({ "a@x.hu": [account("cus_a", "1")], "b@x.hu": [account("cus_b", "2")] }))

  it("credits one row per customer under its key, by the system actor", async () => {
    const { ops, entries } = fakeLedger()
    const outcome = await applyOpening(await plan(), ops)
    expect(outcome).toEqual({ created: 2, replayed: 0, refused: [], failed: [] })
    expect(entries.map((e) => [e.customer_id, e.points, e.reference, e.actor, e.kind])).toEqual([
      ["cus_a", 100, "unas-nyito:1", OPENING_ACTOR, "adjustment"],
      ["cus_b", 31, "unas-nyito:2", OPENING_ACTOR, "adjustment"],
    ])
  })

  it("sent twice, it stores each row once (the second run is a replay)", async () => {
    const { ops, entries } = fakeLedger()
    await applyOpening(await plan(), ops)
    const again = await applyOpening(await plan(), ops)
    expect(again).toEqual({ created: 0, replayed: 2, refused: [], failed: [] })
    expect(entries).toHaveLength(2)
  })

  it("names a key used by another movement and a failing write, and goes on with the rest", async () => {
    const { ops, entries, failFor } = fakeLedger()
    entries.push({ ...stored(999, "unas-nyito:1"), customer_id: "cus_a" })
    failFor.add("unas-nyito:2")
    const outcome = await applyOpening(await plan(), ops)
    expect(outcome.created).toBe(0)
    expect(outcome.refused).toEqual([{ unas_id: "1", why: "reference_conflict" }])
    expect(outcome.failed).toEqual([{ unas_id: "2" }])
  })
})

describe("the command's input and its confirmation", () => {
  const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64")

  it("plan is the default mode and needs a file", () => {
    expect(decodeOpeningInput(b64({ file: "/x/rows.json" }))).toEqual({ mode: "plan", file: "/x/rows.json" })
    expect(() => decodeOpeningInput(b64({}))).toThrow(/file/)
    expect(() => decodeOpeningInput(null)).toThrow(/no input/)
    expect(() => decodeOpeningInput("%%%")).toThrow(/base64/)
  })

  it("apply needs both confirmations and only passes when they repeat the plan", () => {
    expect(() => decodeOpeningInput(b64({ mode: "apply", file: "/x" }))).toThrow(/confirm/)
    const input = decodeOpeningInput(b64({ mode: "apply", file: "/x", confirm_credits: 2, confirm_points: 111 }))
    expect(confirmedBy(input, { credits: 2, credit_points: 111 })).toBe(true)
    expect(confirmedBy(input, { credits: 2, credit_points: 112 })).toBe(false)
    expect(confirmedBy(input, { credits: 3, credit_points: 111 })).toBe(false)
    expect(confirmedBy({ mode: "plan", file: "/x" }, { credits: 0, credit_points: 0 })).toBe(false)
  })

  it("carries the live shop's name to a write; a given but unusable one is an error, never read as absent", () => {
    const apply = { mode: "apply", file: "/x", confirm_credits: 2, confirm_points: 111 }
    const reverse = { mode: "reverse", file: "/x", confirm_reversals: 2, confirm_points: 111 }
    for (const base of [apply, reverse]) {
      expect(decodeOpeningInput(b64({ ...base, confirm_live_shop: " Shop.Example.TEST " }))).toEqual({ ...base, confirm_live_shop: "shop.example.test" })
      expect(decodeOpeningInput(b64(base))).not.toHaveProperty("confirm_live_shop")
      for (const bad of [true, null, "", "yes", "https://shop.example.test", "shop.example.test/hu", 1])
        expect(() => decodeOpeningInput(b64({ ...base, confirm_live_shop: bad }))).toThrow(/confirm_live_shop must be/)
    }
  })

  it("reads the timing run's two words as before (exchange/k7-idomeres-2026-12-22): no new field is needed on the test shop", () => {
    const apply = { mode: "apply", file: "/tmp/k7", confirm_credits: 200, confirm_points: 2000 }
    const reverse = { mode: "reverse", file: "/tmp/k7", confirm_reversals: 200, confirm_points: 2000 }
    expect(decodeOpeningInput(b64(apply))).toStrictEqual(apply)
    expect(decodeOpeningInput(b64(reverse))).toStrictEqual(reverse)
  })
})
