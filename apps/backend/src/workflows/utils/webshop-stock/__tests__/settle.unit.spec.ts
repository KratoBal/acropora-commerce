import {
  journalOf,
  restoreStock,
  settleStock,
  STOCK_SETTLEMENTS_KEY,
  type StockOrderState,
  type StockReservation,
  type StockSettlementOperations,
} from "../settle"

const LOC = "sloc_1"

/** A shop in memory: stocked pieces per inventory item, reservations, one order. `failOn` stops a run at one write. */
const shop = (start: {
  stocked: Record<string, number>
  reservations: [line: string, item: string, quantity: number, backorder?: boolean][]
  links?: Record<string, { inventory_item_id: string; required_quantity: number }[]>
  lines?: string[]
}) => {
  const state = {
    stocked: { ...start.stocked },
    reservations: start.reservations.map(
      ([line, item, quantity, backorder], i): StockReservation => ({
        id: `res_${i + 1}`,
        line_item_id: line,
        inventory_item_id: item,
        location_id: LOC,
        quantity,
        allow_backorder: backorder ?? false,
      })
    ),
    order_state: "live" as StockOrderState,
    metadata: { egyeb: 1 } as Record<string, unknown>,
    failOn: null as string | null,
    goneAfterCreate: false,
    next: 100,
    held: [] as string[],
    unlocked: [] as string[],
    /** Runs once before the first item lock's job: what a checkout or the projector did meanwhile. */
    beforeItemLock: null as null | (() => void),
  }
  const lines = start.lines ?? [...new Set(start.reservations.map((r) => r[0]))]
  const stop = (what: string) => {
    if (state.failOn === what) {
      state.failOn = null
      throw new Error(`stopped at ${what}`)
    }
  }
  const guarded = (what: string, item: string | undefined) => {
    if (!item || state.held[0] !== item || state.held.length !== 1) state.unlocked.push(`${what} ${item}`)
  }
  const itemOf = (id: string) => state.reservations.find((r) => r.id === id)?.inventory_item_id
  const ops: StockSettlementOperations = {
    withLock: (_orderId, job) => job(),
    withItemLock: async (item, job) => {
      const meanwhile = state.beforeItemLock
      state.beforeItemLock = null
      meanwhile?.()
      state.held.push(item)
      try {
        return await job()
      } finally {
        state.held.pop()
      }
    },
    loadOrder: async () => ({
      state: state.order_state,
      metadata: structuredClone(state.metadata),
      items: lines.map((id) => ({ id, variant_id: `var_${id}` })),
    }),
    saveJournal: async (_orderId, journal) => {
      if (Object.values(journal).some((e) => e.state === "done")) stop("done")
      state.metadata = { ...state.metadata, [STOCK_SETTLEMENTS_KEY]: structuredClone(journal) }
    },
    reservations: async (ids) => state.reservations.filter((r) => ids.includes(r.line_item_id)).map((r) => ({ ...r })),
    requiredQuantities: async (variantId) => start.links?.[variantId] ?? [],
    stockedQuantity: async (item) => state.stocked[item] ?? 0,
    adjustStock: async (item, _loc, delta) => {
      guarded("adjust", item)
      stop("adjust")
      state.stocked[item] = (state.stocked[item] ?? 0) + delta
    },
    setReservationQuantity: async (reservation, quantity, allowBackorder) => {
      guarded("set", itemOf(reservation.id))
      stop("release")
      const found = state.reservations.find((r) => r.id === reservation.id)!
      found.quantity = quantity
      found.allow_backorder = allowBackorder
    },
    deleteReservation: async (id) => {
      guarded("delete", itemOf(id))
      stop("release")
      state.reservations = state.reservations.filter((r) => r.id !== id)
    },
    createReservation: async (reservation) => {
      guarded("create", reservation.inventory_item_id)
      state.reservations.push({ id: `res_${state.next++}`, ...reservation })
      if (state.goneAfterCreate) state.order_state = "gone"
    },
  }
  const reserved = (item: string) =>
    state.reservations.filter((r) => r.inventory_item_id === item).reduce((sum, r) => sum + r.quantity, 0)
  /** What the shop offers. */
  const free = (item: string) => (state.stocked[item] ?? 0) - reserved(item)
  return { state, ops, reserved, free }
}

const invoice = (lines: [string, number][], invoice_id = "inv_1") => ({
  invoice_id,
  lines: lines.map(([item_id, quantity]) => ({ item_id, quantity })),
})

describe("settleStock", () => {
  it("takes the invoiced pieces out of the stock and the reservation; the free number stays; a repeat moves nothing", async () => {
    const s = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 2]] })
    expect(await settleStock("order_1", invoice([["i1", 2]]), s.ops)).toMatchObject({ status: "settled" })
    expect([s.state.stocked.a, s.reserved("a"), s.free("a")]).toEqual([3, 0, 3])
    expect(journalOf(s.state.metadata).inv_1.state).toBe("done")
    expect(s.state.metadata.egyeb).toBe(1)
    expect(await settleStock("order_1", invoice([["i1", 2]]), s.ops)).toMatchObject({ status: "already_settled" })
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([3, 0])
  })

  it("never below zero: an orderable product with no stock only loses its reservation", async () => {
    const s = shop({ stocked: { a: 0 }, reservations: [["i1", "a", 1, true]] })
    const result = await settleStock("order_1", invoice([["i1", 1]]), s.ops)
    expect(result).toMatchObject({ status: "settled", rows: [{ taken: 1, stock_taken: 0, allow_backorder: true }] })
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([0, 0])
  })

  it("two lines of one item share the stock that is there", async () => {
    const s = shop({ stocked: { a: 3 }, reservations: [["i1", "a", 2, true], ["i2", "a", 2, true]] })
    await settleStock("order_1", invoice([["i1", 2], ["i2", 2]]), s.ops)
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([0, 0])
    expect(journalOf(s.state.metadata).inv_1.rows.map((r) => r.stock_taken)).toEqual([2, 1])
  })

  it("an invoice for fewer pieces than reserved leaves the rest reserved; a set takes its parts by their count", async () => {
    const s = shop({
      stocked: { a: 10, b: 10 },
      reservations: [["i1", "a", 3], ["i2", "b", 4]],
      links: { var_i2: [{ inventory_item_id: "b", required_quantity: 2 }] },
    })
    await settleStock("order_1", invoice([["i1", 1], ["i2", 2]]), s.ops)
    expect([s.state.stocked.a, s.reserved("a"), s.state.stocked.b, s.reserved("b")]).toEqual([9, 2, 6, 0])
  })

  it("settles the named lines only, and refuses a line that is not the order's", async () => {
    const s = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 1], ["i2", "a", 1]] })
    await settleStock("order_1", invoice([["i1", 1]]), s.ops)
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([4, 1])
    expect(await settleStock("order_1", invoice([["x", 1]], "inv_2"), s.ops)).toMatchObject({ status: "invalid" })
    await settleStock("order_1", invoice([["i2", 1]], "inv_3"), s.ops)
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([3, 0])
  })

  it("stopped after the release and before the mark: the repeat moves nothing, and the storno brings the promise back", async () => {
    const s = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 2]] })
    s.state.failOn = "done"
    await expect(settleStock("order_1", invoice([["i1", 2]]), s.ops)).rejects.toThrow("done")
    expect(journalOf(s.state.metadata).inv_1.state).toBe("planned")
    await settleStock("order_1", invoice([["i1", 2]]), s.ops)
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([3, 0])
    await restoreStock("order_1", invoice([["i1", 2]]), s.ops)
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([5, 2])
  })

  it("a partly invoiced line stopped before the mark is not reduced again by the repeat", async () => {
    const s = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 3]] })
    s.state.failOn = "done"
    await expect(settleStock("order_1", invoice([["i1", 1]]), s.ops)).rejects.toThrow("done")
    await settleStock("order_1", invoice([["i1", 1]]), s.ops)
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([4, 2])
    // the repeat found the settled number: the row kept what it took, so the storno brings it back
    await restoreStock("order_1", invoice([["i1", 1]]), s.ops)
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([5, 3])
  })

  it("stopped between the stock and the release: the repeat errs towards fewer pieces, never more", async () => {
    const s = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 2]] })
    s.state.failOn = "release"
    await expect(settleStock("order_1", invoice([["i1", 2]]), s.ops)).rejects.toThrow("release")
    await settleStock("order_1", invoice([["i1", 2]]), s.ops)
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([1, 0])
  })
})

describe("the inventory item's lock", () => {
  it("every stock and reservation write runs under its own item's lock, one item at a time", async () => {
    const s = shop({ stocked: { a: 5, b: 5 }, reservations: [["i1", "a", 2], ["i2", "b", 3]] })
    await settleStock("order_1", invoice([["i1", 2], ["i2", 1]]), s.ops)
    await restoreStock("order_1", invoice([["i1", 2], ["i2", 1]]), s.ops)
    s.state.order_state = "closed"
    await restoreStock("order_1", invoice([["i1", 2], ["i2", 1]], "inv_2"), s.ops)
    const race = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 2]] })
    await settleStock("order_1", invoice([["i1", 2]]), race.ops)
    race.state.goneAfterCreate = true
    await restoreStock("order_1", invoice([["i1", 2]]), race.ops)
    expect([s.state.unlocked, race.state.unlocked]).toEqual([[], []])
  })

  it("the stock is read again under the lock, and the journal records what really left", async () => {
    const s = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 3, true]] })
    s.state.beforeItemLock = () => {
      s.state.stocked.a = 1
    }
    await settleStock("order_1", invoice([["i1", 3]]), s.ops)
    expect([s.state.stocked.a, s.reserved("a"), journalOf(s.state.metadata).inv_1.rows[0].stock_taken]).toEqual([0, 0, 1])
    await restoreStock("order_1", invoice([["i1", 3]]), s.ops)
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([1, 3])
  })

  it("a reservation changed before the lock is left alone, and a storno gives nothing back for it", async () => {
    const s = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 2]] })
    s.state.beforeItemLock = () => {
      s.state.reservations[0].quantity = 1
    }
    await settleStock("order_1", invoice([["i1", 2]]), s.ops)
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([5, 1])
    expect(journalOf(s.state.metadata).inv_1.rows[0]).toMatchObject({ taken: 0, stock_taken: 0 })
    expect(await restoreStock("order_1", invoice([["i1", 2]]), s.ops)).toMatchObject({ status: "closed", restored: 0 })
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([5, 1])
  })

  it("a reservation replaced before the lock (an order edit) takes nothing, and a storno gives nothing back", async () => {
    const s = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 2]] })
    s.state.beforeItemLock = () => {
      s.state.reservations = [{ ...s.state.reservations[0], id: "res_new", quantity: 1 }]
    }
    await settleStock("order_1", invoice([["i1", 2]]), s.ops)
    expect(journalOf(s.state.metadata).inv_1.rows[0]).toMatchObject({ taken: 0, stock_taken: 0 })
    await restoreStock("order_1", invoice([["i1", 2]]), s.ops)
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([5, 1])
  })
})

describe("restoreStock", () => {
  it("a live order gets its reservation and pieces back; the invoice is closed", async () => {
    const s = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 2]] })
    await settleStock("order_1", invoice([["i1", 2]]), s.ops)
    expect(await restoreStock("order_1", invoice([["i1", 2]]), s.ops)).toMatchObject({ status: "closed", restored: 2 })
    expect([s.state.stocked.a, s.reserved("a"), s.free("a")]).toEqual([5, 2, 3])
    expect(await restoreStock("order_1", invoice([["i1", 2]]), s.ops)).toEqual({ status: "already_closed" })
    expect(await settleStock("order_1", invoice([["i1", 2]]), s.ops)).toEqual({ status: "invoice_closed" })
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([5, 2])
  })

  it("a settle that arrives after the storno takes nothing", async () => {
    const s = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 2]] })
    await restoreStock("order_1", invoice([["i1", 2]]), s.ops)
    expect(await settleStock("order_1", invoice([["i1", 2]]), s.ops)).toEqual({ status: "invoice_closed" })
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([5, 2])
  })

  it("a partly stocked orderable product comes back with its whole promise and only the stock it took", async () => {
    const s = shop({ stocked: { a: 1 }, reservations: [["i1", "a", 3, true]] })
    await settleStock("order_1", invoice([["i1", 3]]), s.ops)
    await restoreStock("order_1", invoice([["i1", 3]]), s.ops)
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([1, 3])
    expect(s.state.reservations[0].allow_backorder).toBe(true)
  })

  it("a partly invoiced line gets the invoiced part back on its standing reservation", async () => {
    const s = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 3]] })
    await settleStock("order_1", invoice([["i1", 1]]), s.ops)
    await restoreStock("order_1", invoice([["i1", 1]]), s.ops)
    expect([s.state.stocked.a, s.reserved("a"), s.state.reservations.length]).toEqual([5, 3, 1])
  })

  it("a handed-over order keeps what settled; an unsettled invoice's reservation is released, the stock untouched", async () => {
    const settled = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 2]] })
    await settleStock("order_1", invoice([["i1", 2]]), settled.ops)
    settled.state.order_state = "closed"
    expect(await restoreStock("order_1", invoice([["i1", 2]]), settled.ops)).toMatchObject({ restored: 0, released: 0 })
    expect([settled.state.stocked.a, settled.reserved("a")]).toEqual([3, 0])

    const unsettled = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 2]] })
    unsettled.state.order_state = "closed"
    expect(await restoreStock("order_1", invoice([["i1", 2]]), unsettled.ops)).toMatchObject({ restored: 0, released: 2 })
    expect([unsettled.state.stocked.a, unsettled.reserved("a")]).toEqual([5, 0])
  })

  it("a canceled order gets no reservation back, also when the cancel comes while the restore runs", async () => {
    const gone = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 2]] })
    await settleStock("order_1", invoice([["i1", 2]]), gone.ops)
    gone.state.order_state = "gone"
    await restoreStock("order_1", invoice([["i1", 2]]), gone.ops)
    expect([gone.state.stocked.a, gone.reserved("a")]).toEqual([3, 0])

    const race = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 2]] })
    await settleStock("order_1", invoice([["i1", 2]]), race.ops)
    race.state.goneAfterCreate = true
    await restoreStock("order_1", invoice([["i1", 2]]), race.ops)
    expect(race.reserved("a")).toBe(0)
  })

  it("a second invoice on the same line after a storno settles once, keyed by its own id", async () => {
    const s = shop({ stocked: { a: 5 }, reservations: [["i1", "a", 1]] })
    await settleStock("order_1", invoice([["i1", 1]]), s.ops)
    await restoreStock("order_1", invoice([["i1", 1]]), s.ops)
    expect(await settleStock("order_1", invoice([["i1", 1]], "inv_2"), s.ops)).toMatchObject({ status: "settled" })
    expect([s.state.stocked.a, s.reserved("a")]).toEqual([4, 0])
  })
})
