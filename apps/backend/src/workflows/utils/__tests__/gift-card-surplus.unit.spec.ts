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
const card = (id: string, amount: number, reference_id = "gc_1") => ({
  id,
  amount,
  reference: "gift_card",
  reference_id,
  metadata: amount > 0 ? { cart_id: "cart_1" } : null,
})

const world = (over: Partial<SurplusOrder> = {}, fail: { line?: boolean; refund?: number; business?: string } = {}) => {
  const order: SurplusOrder = { id: "order_1", status: "pending", metadata: {}, credit_lines: [card("cl_1", 12000)], ...over }
  const goods = 11500
  const calls: string[] = []
  const refunds = new Map<string, number>()
  const errors: string[] = []
  let refundFailures = fail.refund ?? 0
  const sum = () => (order.credit_lines ?? []).reduce((total, line) => total + Number(line!.amount), 0)
  order.total = over.total ?? goods - sum()
  const ops: SurplusOperations = {
    load: async () => ({ ...order, credit_lines: [...(order.credit_lines ?? [])] }),
    businessStatus: async () => fail.business ?? "confirmed",
    addCreditLines: async (_id, lines) => {
      if (fail.line) throw new Error("another order change is active")
      for (const line of lines) {
        calls.push(`line ${line.reference_id} ${line.amount}`)
        order.credit_lines!.push(card(`cl_back_${order.credit_lines!.length}`, line.amount, line.reference_id))
      }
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
    setFailures: async (_order, failures) => {
      order.metadata = { ...order.metadata, [SURPLUS_FAILURES_KEY]: failures }
    },
    lock: (_id, job) => job(),
    log: { info: () => undefined, error: (message) => errors.push(message) },
  }
  return { order, ops, calls, errors }
}

describe("returnGiftCardSurplus", () => {
  it("puts the line on the order first, then the money on the card", async () => {
    const { order, ops, calls } = world()
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("done")
    expect(calls).toEqual(["line gc_1 -500", "refund gc_1 500 cart_1 surplus:order_1:cl_back_1"])
    expect(order.total).toBe(0)
  })

  it("does nothing a second time", async () => {
    const { ops, calls } = world()
    await returnGiftCardSurplus("order_1", ops)
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("done")
    expect(calls).toHaveLength(2)
  })

  it("finishes the ledger half of a run that stopped after the line, without a second line", async () => {
    const { ops, calls, errors, order } = world({}, { refund: 1 })
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("failed")
    expect(calls).toEqual(["line gc_1 -500"])
    expect(needsSurplusRun(order)).toBe(true)
    expect(errors[0]).toContain("tried again")
    expect(await returnGiftCardSurplus("order_1", ops)).toBe("done")
    expect(calls).toEqual(["line gc_1 -500", "refund gc_1 500 cart_1 surplus:order_1:cl_back_1"])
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

describe("surplusLinesOf", () => {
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
