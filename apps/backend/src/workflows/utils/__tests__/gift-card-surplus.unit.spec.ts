import {
  needsSurplusRun,
  returnGiftCardSurplus,
  SURPLUS_FAILURES_KEY,
  surplusLinesOf,
  type SurplusOperations,
  type SurplusOrder,
} from "../gift-card-surplus/surplus"

/*
  THE SURPLUS GOES BACK TO THE CARD (card d305e78a; the test shop's #333: 11 500 Ft order, 12 000 Ft off the card). Red: money
  goes back before the order says so, or twice (a second run, a run that stopped halfway); a cancelled order is written back
  here too; an order that keeps failing is tried forever without a clear line.
*/
const card = (id: string, amount: number, reference_id = "gc_1", version?: number) => ({
  id,
  amount,
  reference: "gift_card",
  reference_id,
  // Medusa stamps the lines a change creates, and carries the stamp on (apply-order-changes)
  metadata: (amount > 0 ? { cart_id: "cart_1" } : version ? { created_in_version: version } : null) as Record<string, unknown> | null,
})

const world = (over: Partial<SurplusOrder> = {}, fail: { line?: boolean; refund?: number; business?: string } = {}) => {
  const order: SurplusOrder = { id: "order_1", status: "pending", metadata: {}, credit_lines: [card("cl_1", 12000)], ...over }
  const goods = 11500
  const calls: string[] = []
  const pointKeys = new Set<string>()
  const refunds = new Map<string, number>()
  const errors: string[] = []
  const mails: { card: string; amount: number; key: string }[] = []
  let refundFailures = fail.refund ?? 0
  let version = 1
  /* EVERY new order version copies the credit lines under NEW ids (an edit, a fulfillment, a shipment, a delivery, a return):
     @medusajs/order 2.24.2 dist/utils/apply-order-changes.js */
  const newVersion = () => {
    version += 1
    order.credit_lines = (order.credit_lines ?? []).map((line) => ({ ...line!, id: `${line!.id}_v${version}` }))
  }
  const sum = () => (order.credit_lines ?? []).reduce((total, line) => total + Number(line!.amount), 0)
  order.total = over.total ?? goods - sum()
  const ops: SurplusOperations = {
    load: async () => ({ ...order, credit_lines: [...(order.credit_lines ?? [])] }),
    businessStatus: async () => fail.business ?? "confirmed",
    addCreditLines: async (_id, lines) => {
      if (fail.line) throw new Error("another order change is active")
      for (const line of lines) {
        calls.push(`line ${line.reference_id} ${line.amount}`)
        order.credit_lines!.push({
          ...card(`cl_back_${order.credit_lines!.length}`, line.amount, line.reference_id, version + 1),
          reference: line.reference,
        })
      }
      newVersion()
      order.total = goods - sum()
    },
    refundCard: async (input) => {
      if (refundFailures > 0) {
        refundFailures -= 1
        throw new Error("the ledger is away")
      }
      if (refunds.has(input.key)) return { repeated: true }
      calls.push(`refund ${input.gift_card_id} ${input.amount} ${input.reference} ${input.key}`)
      refunds.set(input.key, input.amount)
      return { repeated: false }
    },
    refundPoints: async (input) => {
      if (refundFailures > 0) {
        refundFailures -= 1
        throw new Error("the ledger is away")
      }
      const key = `${input.cart_id}:v${input.version}`
      if (pointKeys.has(key)) return { repeated: true }
      pointKeys.add(key)
      calls.push(`points ${input.customer_id} ${input.points} ${input.order_id} ${key}`)
      return { repeated: false }
    },
    setFailures: async (_orderId, failures) => {
      order.metadata = { ...order.metadata, [SURPLUS_FAILURES_KEY]: failures }
    },
    lock: (_id, job) => job(),
    notify: async (_order, back) => {
      mails.push(back)
    },
    log: { info: () => undefined, error: (message) => errors.push(message) },
  }
  return { order, ops, calls, errors, mails, newVersion }
}

describe("returnGiftCardSurplus", () => {
  it("puts the line on the order first, then the money on the card", async () => {
    const { order, ops, calls } = world()
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("done")
    expect(calls).toEqual(["line gc_1 -500", "refund gc_1 500 cart_1 surplus:order_1:gc_1:v2"])
    expect(order.total).toBe(0)
  })

  it("does nothing a second time", async () => {
    const { ops, calls } = world()
    await returnGiftCardSurplus("order_1", ops)
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("done")
    expect(calls).toHaveLength(2)
  })

  /* barracuda on #1252: keyed by the line's id, each later version of the order gave the same surplus again (500, 1 000,
     1 500, up to what the card had paid), while the order kept saying 11 500 */
  it("gives nothing more after a fulfillment or a shipment has copied the lines under new ids", async () => {
    const { ops, calls, newVersion } = world()
    await returnGiftCardSurplus("order_1", ops)
    for (let change = 0; change < 3; change++) {
      newVersion()
      await returnGiftCardSurplus("order_1", ops)
    }
    expect(calls).toEqual(["line gc_1 -500", "refund gc_1 500 cart_1 surplus:order_1:gc_1:v2"])
  })

  it("refuses a written-back line that does not say which version made it, and moves no money", async () => {
    const { ops, calls, errors } = world({ credit_lines: [card("cl_1", 12000), card("cl_x", -500)], total: 0 })
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("failed")
    expect(calls).toEqual([])
    expect(errors[0]).toContain("version")
  })

  it("finishes the ledger half of a run that stopped after the line, without a second line", async () => {
    const { ops, calls, errors, order } = world({}, { refund: 1 })
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("failed")
    expect(calls).toEqual(["line gc_1 -500"])
    expect(needsSurplusRun(order)).toBe(true)
    expect(errors[0]).toContain("tried again")
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("done")
    expect(calls).toEqual(["line gc_1 -500", "refund gc_1 500 cart_1 surplus:order_1:gc_1:v2"])
    expect(order.metadata?.[SURPLUS_FAILURES_KEY]).toBe(0)
  })

  it("moves no money when the line is refused", async () => {
    const { ops, calls, order } = world({}, { line: true })
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("failed")
    expect(calls).toEqual([])
    expect(order.metadata?.[SURPLUS_FAILURES_KEY]).toBe(1)
  })

  it("says clearly after the third failure that a person has to look", async () => {
    const { ops, errors, order } = world({}, { line: true })
    for (let run = 0; run < 3; run++) await returnGiftCardSurplus("order_1", ops)
    expect(order.metadata?.[SURPLUS_FAILURES_KEY]).toBe(3)
    expect(errors[2]).toContain("3 times")
    expect(errors[2]).toContain("put it back by hand")
  })

  it("leaves a cancelled and an unsuccessfully closed order to the cancellation", async () => {
    for (const [over, fail] of [
      [{ status: "canceled" }, {}],
      [{}, { business: "closed_unsuccessfully" }],
    ] as const) {
      const { ops, calls } = world(over, fail)
      expect(await returnGiftCardSurplus("order_1", ops)).toBe("cancelled")
      expect(calls).toEqual([])
    }
  })

  it("leaves an order the card does not overpay, and one without a card", async () => {
    for (const over of [{ total: 0 }, { total: 500 }, { total: -6.1e-21 }, { total: -500, credit_lines: [] }]) {
      const { ops, calls } = world(over)
      expect(await returnGiftCardSurplus("order_1", ops)).toBe("nothing")
      expect(calls).toEqual([])
    }
  })
})

// card 8580f7f4: the customer is told what went back to which card, once
describe("returnGiftCardSurplus, the customer's mail", () => {
  const back = { card: "gc_1", amount: 500, key: "surplus:order_1:gc_1:v2" }

  it("is asked for once, by the run that put the money on the card", async () => {
    const { ops, mails, newVersion } = world()
    await returnGiftCardSurplus("order_1", ops)
    expect(mails).toEqual([back])
    newVersion()
    await returnGiftCardSurplus("order_1", ops)
    expect(mails).toEqual([back])
  })

  it("waits for the money: none when the ledger is away, one when a later run gets it there", async () => {
    const { ops, mails } = world({}, { refund: 1 })
    await returnGiftCardSurplus("order_1", ops)
    expect(mails).toEqual([])
    await returnGiftCardSurplus("order_1", ops)
    expect(mails).toEqual([back])
  })

  it("is still asked for the card whose money got there when the next card's fails", async () => {
    const { ops, mails } = world({ credit_lines: [card("cl_1", 100), card("cl_2", 12000, "gc_2")], total: -600 })
    const refundCard = ops.refundCard
    ops.refundCard = async (input) => {
      if (input.gift_card_id === "gc_2") throw new Error("the ledger is away")
      return refundCard(input)
    }
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("failed")
    expect(mails.map((mail) => [mail.card, mail.amount])).toEqual([["gc_1", 100]])
  })

  it("that fails is logged and is no failure of the write-back", async () => {
    const { ops, order, errors } = world()
    ops.notify = async () => {
      throw new Error("no mail server")
    }
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("done")
    expect(order.metadata?.[SURPLUS_FAILURES_KEY]).toBeUndefined()
    expect(errors).toEqual([expect.stringContaining("the mail about it was not sent (no mail server)")])
  })
})

describe("surplusLinesOf", () => {
  it("never asks for more than the order owes (a fraction is left, not rounded up)", () => {
    expect(surplusLinesOf({ id: "order_1", total: -500.5, credit_lines: [card("cl_1", 12000)] })).toEqual([
      { reference: "gift_card", reference_id: "gc_1", amount: -500 },
    ])
  })

  it("takes the surplus out of what each card still pays, not more", () => {
    const order = {
      id: "order_1",
      total: -700,
      credit_lines: [card("cl_1", 600), card("cl_2", -100), card("cl_3", 5000, "gc_2")],
    }
    expect(surplusLinesOf(order)).toEqual([
      { reference: "gift_card", reference_id: "gc_1", amount: -500 },
      { reference: "gift_card", reference_id: "gc_2", amount: -200 },
    ])
  })
})

// card b5677bad: the same for the customer's points (the test shop's #345: 8 000 Ft of goods left, 16 500 points on it, total -8 500)
describe("returnGiftCardSurplus, loyalty points", () => {
  const points = (amount: number, metadata: Record<string, unknown> | null, id = "cl_1") => ({
    id,
    amount,
    reference: "loyalty_points",
    reference_id: "cus_1",
    metadata,
  })
  const order345 = () => ({ credit_lines: [points(16500, { points: 16500, cart_id: "cart_1" })] })
  const wanted = ["line cus_1 -5000", "points cus_1 5000 order_1 cart_1:v2"]

  it("puts the line on the order first, then the points in the ledger, once, however often the lines are copied", async () => {
    const { order, ops, calls, mails, newVersion } = world(order345())
    expect(order.total).toBe(-5000)
    for (let run = 0; run < 3; run++) {
      expect(await returnGiftCardSurplus("order_1", ops)).toBe("done")
      newVersion()
    }
    expect(calls).toEqual(wanted)
    expect(order.total).toBe(0)
    expect(mails).toEqual([])
  })

  it("finishes the ledger half of a run that stopped after the line", async () => {
    const { ops, calls, order } = world(order345(), { refund: 1 })
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("failed")
    expect(needsSurplusRun(order)).toBe(true)
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("done")
    expect(calls).toEqual(wanted)
  })

  it("counts whole points at what one was worth in THIS order, and leaves the rest of the forints", async () => {
    const { ops, calls, order } = world({ credit_lines: [points(15000, { points: 3000, cart_id: "cart_1" })], total: -3502 })
    order.total = -3502
    expect(surplusLinesOf(order)).toEqual([{ reference: "loyalty_points", reference_id: "cus_1", amount: -3500 }])
    await returnGiftCardSurplus("order_1", ops)
    expect(calls).toEqual(["line cus_1 -3500", "points cus_1 700 order_1 cart_1:v2"])
  })

  it.each([
    ["a line that does not say its points", points(16500, { cart_id: "cart_1" })],
    ["a line that does not say its cart", points(16500, { points: 16500 })],
  ])("moves no points on %s, says so, and does not stop the sweep", async (_name, line) => {
    const { ops, calls, errors, order } = world({ credit_lines: [line] })
    expect(needsSurplusRun(order)).toBe(true)
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("failed")
    expect(calls.filter((call) => call.startsWith("points"))).toEqual([])
    expect(errors).toHaveLength(1)
  })

  it("moves no points for a written-back line that does not name its order version (no fallback key)", async () => {
    const { ops, calls, errors } = world({ credit_lines: [...order345().credit_lines, points(-5000, {}, "cl_2")], total: 0 })
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("failed")
    expect(calls).toEqual([])
    expect(errors).toHaveLength(1)
  })
})
