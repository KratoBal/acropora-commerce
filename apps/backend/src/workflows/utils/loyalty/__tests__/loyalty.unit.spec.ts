import type { LoyaltyEntryRow, NewLoyaltyEntry } from "../../../../modules/loyalty/service"
import { sumPoints } from "../../../../modules/loyalty/balance"
import {
  adjustLoyalty,
  adminEntryView,
  loyaltyOperations,
  readLoyalty,
  RECENT_ORDER,
  storeEntryView,
  type LoyaltyOperations,
} from "../loyalty"

/*
  WHAT TURNS THIS RED (loyalty ledger, first PR). A credit or debit stored for a customer that does not exist; a debit
  that takes the balance below zero; the same key stored twice (a retry doubling the points) or a DIFFERENT movement
  answered as a replay; a lost race on the key not answered with the winner; the customer's own view carrying the reason
  or the actor; the balance not being the sum of the rows.

  THE FAKE IS THE MODULE'S CONTRACT, NOT A SHORTCUT: it refuses a second row under a used key the way the unique index
  does, and measures a debit against the balance the way `addEntryChecked_` does. A test that stubbed those away would
  pass on any implementation.
*/
type Store = { rows: LoyaltyEntryRow[]; customers: Set<string>; clock: number; merged: Map<string, string>; sweeps: string[] }

const fakeOps = (
  customers: string[] = ["cus_1"],
  merged: Record<string, string> = {},
): { ops: LoyaltyOperations; store: Store } => {
  const store: Store = { rows: [], customers: new Set(customers), clock: 0, merged: new Map(Object.entries(merged)), sweeps: [] }
  const row = (customerId: string, points: number, reference: string | null): LoyaltyEntryRow => {
    store.clock += 1
    return {
      id: `loyent_${store.clock}`,
      customer_id: customerId,
      kind: "adjustment",
      points,
      order_id: null,
      reference,
      reason: "r",
      actor: "system",
      created_at: new Date(Date.UTC(2026, 10, 19, 0, 0, store.clock)),
    }
  }
  const ops: LoyaltyOperations = {
    customerExists: async (id) => store.customers.has(id),
    balanceOf: async (id) => sumPoints(store.rows.filter((r) => r.customer_id === id)),
    recent: async (id, limit) =>
      store.rows
        .filter((r) => r.customer_id === id)
        .sort((a, b) => Number(new Date(b.created_at)) - Number(new Date(a.created_at)))
        .slice(0, limit),
    findByReference: async (reference) => store.rows.find((r) => r.reference === reference) ?? null,
    addEntryChecked: async (input: NewLoyaltyEntry) => {
      const balance = sumPoints(store.rows.filter((r) => r.customer_id === input.customer_id))
      if (input.points < 0 && balance + input.points < 0) return { status: "overdraw", balance }
      if (input.reference && store.rows.some((r) => r.reference === input.reference)) throw new Error("unique violation")
      store.clock += 1
      const entry: LoyaltyEntryRow = {
        id: `loyent_${store.clock}`,
        customer_id: input.customer_id,
        kind: input.kind,
        points: input.points,
        order_id: input.order_id ?? null,
        reference: input.reference ?? null,
        reason: input.reason,
        actor: input.actor,
        created_at: new Date(Date.UTC(2026, 10, 19, 0, 0, store.clock)),
      }
      store.rows.push(entry)
      return { status: "ok", entry }
    },
    mergedInto: async (id) => store.merged.get(id) ?? null,
    // the module's transfer, reduced: the guest's balance out and in, as two rows
    sweep: async (from, to) => {
      store.sweeps.push(`${from}->${to}`)
      const balance = sumPoints(store.rows.filter((r) => r.customer_id === from))
      if (balance <= 0) return
      store.rows.push(row(from, -balance, `transfer:${from}:${store.clock}`), row(to, balance, `transfer-in:${from}:${store.clock}`))
    },
  }
  return { ops, store }
}

const credit = (points: number, extra: Record<string, unknown> = {}) => ({
  customer_id: "cus_1",
  points,
  reason: "kompenzáció",
  ...extra,
})

describe("adjustLoyalty", () => {
  it("stores a credit and answers the new balance", async () => {
    const { ops, store } = fakeOps()
    const result = await adjustLoyalty(ops, credit(500), "user_1")
    expect(result).toMatchObject({ status: "created", balance: 500 })
    expect(store.rows).toHaveLength(1)
    expect(store.rows[0]).toMatchObject({ kind: "adjustment", points: 500, actor: "user_1", reason: "kompenzáció" })
  })

  it("refuses a customer that does not exist, and stores nothing", async () => {
    const { ops, store } = fakeOps()
    expect(await adjustLoyalty(ops, credit(5, { customer_id: "cus_typo" }), "user_1")).toEqual({ status: "customer_not_found" })
    expect(store.rows).toHaveLength(0)
  })

  it("lets a debit down to exactly zero, and refuses one below it with the balance it measured", async () => {
    const { ops, store } = fakeOps()
    await adjustLoyalty(ops, credit(300), "user_1")
    expect(await adjustLoyalty(ops, credit(-301), "user_1")).toEqual({ status: "overdraw", balance: 300 })
    expect(store.rows).toHaveLength(1)
    expect(await adjustLoyalty(ops, credit(-300), "user_1")).toMatchObject({ status: "created", balance: 0 })
  })

  it("answers a retry with the stored row and stores nothing a second time", async () => {
    const { ops, store } = fakeOps()
    const first = await adjustLoyalty(ops, credit(100, { reference: "os-1" }), "user_1")
    const second = await adjustLoyalty(ops, credit(100, { reference: "os-1" }), "user_1")
    expect(first.status).toBe("created")
    expect(second).toMatchObject({ status: "replayed", balance: 100 })
    expect(store.rows).toHaveLength(1)
  })

  it("does not call a different movement under a used key a replay", async () => {
    const { ops, store } = fakeOps(["cus_1", "cus_2"])
    await adjustLoyalty(ops, credit(100, { reference: "os-1" }), "user_1")
    expect(await adjustLoyalty(ops, credit(200, { reference: "os-1" }), "user_1")).toEqual({ status: "reference_conflict" })
    expect(await adjustLoyalty(ops, credit(100, { reference: "os-1", customer_id: "cus_2" }), "user_1")).toEqual({
      status: "reference_conflict",
    })
    expect(store.rows).toHaveLength(1)
  })

  it("answers the winner when two identical requests race on the key", async () => {
    const { ops, store } = fakeOps()
    // the key looks free to the loser's first look, and the winner's row stands by the time the insert is refused
    let looked = 0
    const racing: LoyaltyOperations = {
      ...ops,
      findByReference: async (reference) => {
        looked += 1
        return looked === 1 ? null : ops.findByReference(reference)
      },
    }
    await adjustLoyalty(ops, credit(100, { reference: "os-2" }), "user_1")
    const loser = await adjustLoyalty(racing, credit(100, { reference: "os-2" }), "user_2")
    expect(loser).toMatchObject({ status: "replayed", balance: 100 })
    expect(store.rows).toHaveLength(1)
  })

  it("answers the first of two identical debits when the second finds the balance already taken from (af32774a)", async () => {
    const { ops, store } = fakeOps()
    await adjustLoyalty(ops, credit(1000), "user_1")
    // the second one looks for the key just before the first is stored, and measures the balance after it
    const racing = (first: Partial<Parameters<typeof credit>[1]> = {}): LoyaltyOperations => {
      let looked = 0
      return {
        ...ops,
        findByReference: async (reference) => {
          looked += 1
          if (looked > 1) return await ops.findByReference(reference)
          await adjustLoyalty(ops, credit(-1000, { reference, ...first }), "user_1")
          return null
        },
      }
    }
    const second = await adjustLoyalty(racing(), credit(-1000, { reference: "pos-1" }), "user_2")
    expect(second).toMatchObject({ status: "replayed", balance: 0, entry: { reference: "pos-1", points: -1000 } })
    expect(store.rows.filter((r) => r.reference === "pos-1")).toHaveLength(1)

    // the key was taken by ANOTHER movement meanwhile: that is a conflict, not this one's success
    await adjustLoyalty(ops, credit(1000), "user_1")
    expect(await adjustLoyalty(racing({ points: -999 }), credit(-1000, { reference: "pos-2" }), "user_2")).toEqual({
      status: "reference_conflict",
    })
    // and a debit that is simply too large stays refused, with a key or without
    for (const reference of ["pos-3", undefined])
      expect(await adjustLoyalty(ops, credit(-1000, { reference }), "user_1")).toEqual({ status: "overdraw", balance: 1 })
  })

  it("rethrows a failure that is not a lost race on the key", async () => {
    const { ops } = fakeOps()
    const broken: LoyaltyOperations = { ...ops, addEntryChecked: async () => Promise.reject(new Error("db down")) }
    await expect(adjustLoyalty(broken, credit(5, { reference: "os-3" }), "user_1")).rejects.toThrow("db down")
    await expect(adjustLoyalty(broken, credit(5), "user_1")).rejects.toThrow("db down")
  })
})

describe("the order of the newest rows", () => {
  it("is newest first, with the id as the tie-breaker", () => {
    expect(Object.entries(RECENT_ORDER)).toEqual([
      ["created_at", "DESC"],
      ["id", "DESC"],
    ])
  })
})

describe("readLoyalty and the two views", () => {
  it("is the sum of the rows, newest first, limited", async () => {
    const { ops } = fakeOps()
    for (const points of [10, 20, 30]) await adjustLoyalty(ops, credit(points), "user_1")
    const result = await readLoyalty(ops, "cus_1", { limit: 2, checkCustomer: true })
    if (result.status !== "ok") throw new Error("expected ok")
    expect(result.balance).toBe(60)
    expect(result.entries.map((e) => e.points)).toEqual([30, 20])
  })

  it("answers not found for an unknown customer only where it asks", async () => {
    const { ops } = fakeOps()
    expect(await readLoyalty(ops, "cus_none", { limit: 5, checkCustomer: true })).toEqual({ status: "customer_not_found" })
    expect(await readLoyalty(ops, "cus_none", { limit: 5, checkCustomer: false })).toEqual({
      status: "ok",
      balance: 0,
      entries: [],
      mergedInto: null,
    })
  })

  it("keeps the reason and the actor from the customer's view, and shows them to the OS", async () => {
    const { ops } = fakeOps()
    const created = await adjustLoyalty(ops, credit(50, { reason: "belső megjegyzés" }), "user_9")
    if (created.status !== "created") throw new Error("expected created")
    const store = storeEntryView(created.entry)
    expect(Object.keys(store).sort()).toEqual(["created_at", "id", "kind", "order_id", "points"])
    expect(JSON.stringify(store)).not.toContain("belső")
    expect(JSON.stringify(store)).not.toContain("user_9")
    expect(adminEntryView(created.entry)).toMatchObject({ reason: "belső megjegyzés", actor: "user_9", created_at: "2026-11-19T00:00:01.000Z" })
  })
})

describe("a guest merged into a registered account (card e295215d, acrobot 65098)", () => {
  const GUEST = "cus_guest"
  const REG = "cus_reg"
  const toGuest = (points: number, reference?: string) => ({
    customer_id: GUEST,
    points,
    reason: "bolti eladás",
    ...(reference ? { reference } : {}),
  })

  it("a credit sent to the merged guest lands on the account, after sweeping what was left on the guest", async () => {
    const { ops, store } = fakeOps([GUEST, REG])
    await adjustLoyalty(ops, toGuest(100, "pos:sale_1"), "os")
    store.merged.set(GUEST, REG)
    const result = await adjustLoyalty(ops, toGuest(40, "pos:sale_2"), "os")
    if (result.status !== "created") throw new Error("expected created")
    expect(result.entry.customer_id).toBe(REG)
    expect(result.balance).toBe(140)
    expect(sumPoints(store.rows.filter((r) => r.customer_id === GUEST))).toBe(0)
    expect(store.sweeps).toEqual([`${GUEST}->${REG}`])
  })

  it("a retry of a credit made BEFORE the merge is still a replay, not a conflict, and answers the account's balance", async () => {
    const { ops, store } = fakeOps([GUEST, REG])
    await adjustLoyalty(ops, toGuest(100, "pos:sale_1"), "os")
    store.merged.set(GUEST, REG)
    const again = await adjustLoyalty(ops, toGuest(100, "pos:sale_1"), "os")
    expect(again).toMatchObject({ status: "replayed", balance: 100 })
    expect(store.rows.filter((r) => r.reference === "pos:sale_1")).toHaveLength(1)
  })

  it("a retry of a credit made AFTER the merge, still sent to the guest's id, is a replay (the row stands on the account)", async () => {
    const { ops, store } = fakeOps([GUEST, REG])
    store.merged.set(GUEST, REG)
    await adjustLoyalty(ops, toGuest(25, "pos:sale_3"), "os")
    const again = await adjustLoyalty(ops, toGuest(25, "pos:sale_3"), "os")
    expect(again).toMatchObject({ status: "replayed", balance: 25 })
    expect(store.rows.filter((r) => r.reference === "pos:sale_3")).toHaveLength(1)
  })

  it("a debit sent to the merged guest is measured against the account's balance", async () => {
    const { ops, store } = fakeOps([GUEST, REG])
    await adjustLoyalty(ops, { customer_id: REG, points: 500, reason: "x" }, "os")
    store.merged.set(GUEST, REG)
    expect(await adjustLoyalty(ops, toGuest(-300, "pos-redeem:k1"), "os")).toMatchObject({ status: "created", balance: 200 })
    expect(await adjustLoyalty(ops, toGuest(-300, "pos-redeem:k2"), "os")).toEqual({ status: "overdraw", balance: 200 })
  })

  it("the admin read of the merged guest is the account's, and names it; the store read follows nothing", async () => {
    const { ops, store } = fakeOps([GUEST, REG])
    await adjustLoyalty(ops, toGuest(70), "os")
    store.merged.set(GUEST, REG)
    const admin = await readLoyalty(ops, GUEST, { limit: 5, checkCustomer: true })
    expect(admin).toMatchObject({ status: "ok", balance: 70, mergedInto: REG })
    store.sweeps.length = 0
    expect(await readLoyalty(ops, REG, { limit: 5, checkCustomer: false })).toMatchObject({ balance: 70, mergedInto: null })
    expect(store.sweeps).toEqual([])
  })

  it("follows a chain, but stops on a loop", async () => {
    const chain = fakeOps(["cus_a", "cus_b", "cus_c"], { cus_a: "cus_b", cus_b: "cus_c" })
    const viaChain = await adjustLoyalty(chain.ops, { customer_id: "cus_a", points: 5, reason: "x" }, "os")
    if (viaChain.status !== "created") throw new Error("expected created")
    expect(viaChain.entry.customer_id).toBe("cus_c")

    const loop = fakeOps(["cus_a", "cus_b"], { cus_a: "cus_b", cus_b: "cus_a" })
    const viaLoop = await adjustLoyalty(loop.ops, { customer_id: "cus_a", points: 5, reason: "x" }, "os")
    if (viaLoop.status !== "created") throw new Error("expected created")
    expect(viaLoop.entry.customer_id).toBe("cus_b")
    expect(loop.store.sweeps).toEqual(["cus_a->cus_b"])
  })

  it("an unmerged customer is credited as before, with no sweep", async () => {
    const { ops, store } = fakeOps([GUEST])
    const result = await adjustLoyalty(ops, toGuest(10), "os")
    if (result.status !== "created") throw new Error("expected created")
    expect(result.entry.customer_id).toBe(GUEST)
    expect(store.sweeps).toEqual([])
  })
})

describe("loyaltyOperations: which merge is followed", () => {
  const scopeWith = (customer: Record<string, unknown> | null, transfer = jest.fn(async () => ({ points: 0, repeated: false }))) => {
    const logger = { error: jest.fn() }
    const scope = {
      resolve: (key: string) => {
        if (key === "logger") return logger
        if (key === "customer") return { listCustomers: async () => (customer ? [customer] : []) }
        if (key === "loyalty") return { transferPoints: transfer }
        throw new Error(`unknown ${key}`)
      },
    }
    return { ops: loyaltyOperations(scope as never), logger, transfer }
  }

  it("follows the mark of a guest only: an account can edit its own metadata in the store", async () => {
    expect(await scopeWith({ id: "g", has_account: false, metadata: { merged_into: "cus_reg" } }).ops.mergedInto("g")).toBe("cus_reg")
    expect(await scopeWith({ id: "a", has_account: true, metadata: { merged_into: "cus_x" } }).ops.mergedInto("a")).toBeNull()
    expect(await scopeWith({ id: "g", has_account: false, metadata: {} }).ops.mergedInto("g")).toBeNull()
    expect(await scopeWith({ id: "g", has_account: false, metadata: { merged_into: "  " } }).ops.mergedInto("g")).toBeNull()
    expect(await scopeWith(null).ops.mergedInto("nobody")).toBeNull()
  })

  it("a failing sweep is logged with both customers, and the credit goes on", async () => {
    const { ops, logger } = scopeWith(null, jest.fn(async () => Promise.reject(new Error("moved elsewhere"))))
    await expect(ops.sweep("cus_guest", "cus_reg")).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledWith(expect.stringMatching(/cus_guest.*cus_reg.*moved elsewhere/))
  })
})
