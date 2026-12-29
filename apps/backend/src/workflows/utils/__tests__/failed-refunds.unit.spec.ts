import {
  checkFailedRefunds,
  FAILED_REFUND_LOOK_BACK_DAYS,
  failedRefundSummary,
  findFailedRefunds,
  markWithFailedRefund,
  type FailedRefund,
  type FailedRefundOperations,
  type RefundedPayment,
  type StripeRefundFacts,
  type StripeRefundView,
} from "../failed-refunds"

/*
  WHAT TURNS IT RED: a refund that went through taken for a failed one; a failed refund somebody made good at Stripe asked for again; a plain
  difference written on the order; a write while Stripe is silent; the record written off without the mark; an amount added twice after a
  round cut in half.
*/
const payment = (over: Partial<RefundedPayment> = {}): RefundedPayment => ({
  id: "pay_1",
  orderId: "order_1",
  intentId: "pi_1",
  shared: false,
  outstanding: 0,
  refunds: [{ id: "ref_1", amount: 33490, createdAt: 1000 }],
  ...over,
})
const refund = (over: Partial<StripeRefundFacts> = {}): StripeRefundFacts => ({
  id: "re_1",
  amount: 33490,
  failed: true,
  createdAt: 1000,
  payment: null,
  record: null,
  ...over,
})
const stripe = (over: Partial<StripeRefundView> = {}): StripeRefundView => ({ taken: 33490, released: 0, refunded: 0, refunds: [refund()], ...over })

describe("which refund failed", () => {
  it("names the shop's refund whose money came back (#1051, measured)", () => {
    expect(findFailedRefunds(payment(), stripe())).toEqual({ failed: [{ refundId: "ref_1", stripeId: "re_1", amount: 33490 }], unexplained: 0 })
  })

  it("finds nothing when the refund went through, or waits", () => {
    expect(findFailedRefunds(payment(), stripe({ refunded: 33490, refunds: [refund({ failed: false })] }))).toEqual({ failed: [], unexplained: 0 })
  })

  it("finds nothing when a person sent the money back at Stripe after the failure", () => {
    expect(findFailedRefunds(payment(), stripe({ refunded: 33490, refunds: [refund({ id: "re_2", failed: false }), refund()] }))).toEqual({
      failed: [],
      unexplained: 0,
    })
  })

  it("only signals a difference no failed refund explains", () => {
    expect(findFailedRefunds(payment(), stripe({ refunds: [] }))).toEqual({ failed: [], unexplained: 33490 })
    // a failed refund of another amount is not the shop's
    expect(findFailedRefunds(payment(), stripe({ refunds: [refund({ amount: 5000 })] }))).toEqual({ failed: [], unexplained: 33490 })
  })

  it("does not name a failed refund whose money only came back in part", () => {
    expect(findFailedRefunds(payment(), stripe({ refunded: 30000, refunds: [refund(), refund({ id: "re_2", amount: 30000, failed: false })] }))).toEqual({
      failed: [],
      unexplained: 3490,
    })
  })

  it("says nothing when Stripe has LESS than the shop thinks (a refund started at Stripe)", () => {
    expect(findFailedRefunds(payment({ outstanding: 33490, refunds: [] }), stripe({ refunded: 33490, refunds: [refund({ failed: false })] }))).toEqual({
      failed: [],
      unexplained: 0,
    })
  })

  it("does not take the hold's released part for money that is here, or for a refund", () => {
    const released = refund({ id: "re_rel", amount: 400, failed: false })
    const facts = { taken: 600, released: 400, refunds: [released, refund({ amount: 600 })] }
    const shop = payment({ refunds: [{ id: "ref_1", amount: 600, createdAt: 1000 }] })
    expect(findFailedRefunds(shop, stripe({ ...facts, refunded: 400 })).failed).toEqual([{ refundId: "ref_1", stripeId: "re_1", amount: 600 }])
    expect(findFailedRefunds(shop, stripe({ ...facts, refunded: 1000, refunds: [released, refund({ amount: 600, failed: false })] }))).toEqual({
      failed: [],
      unexplained: 0,
    })
  })

  it("takes the nearest of two refunds of the same amount", () => {
    const shop = payment({
      refunds: [
        { id: "ref_old", amount: 1000, createdAt: 1000 },
        { id: "ref_new", amount: 1000, createdAt: 900_000 },
      ],
    })
    const facts = stripe({
      taken: 2000,
      refunded: 1000,
      refunds: [refund({ amount: 1000, createdAt: 901_000 }), refund({ id: "re_ok", amount: 1000, createdAt: 2000, failed: false })],
    })
    expect(findFailedRefunds(shop, facts)).toEqual({ failed: [{ refundId: "ref_new", stripeId: "re_1", amount: 1000 }], unexplained: 0 })
  })

  describe("on a mixed cart's intent", () => {
    const shop = payment({ shared: true, refunds: [{ id: "ref_1", amount: 2000, createdAt: 1000 }] })
    const own = refund({ amount: 2000, payment: "pay_1", record: "ref_1" })
    const other = refund({ id: "re_other", amount: 5000, payment: "pay_2", record: "ref_9" })

    it("reads the own part only", () => {
      expect(findFailedRefunds(shop, stripe({ taken: 2000, refunds: [own] })).failed).toHaveLength(1)
      // the other order's refund went out, and the other order's refund failed: neither is this order's
      expect(findFailedRefunds(shop, stripe({ taken: 2000, refunded: 5000, refunds: [own, { ...other, failed: false }] })).failed).toHaveLength(1)
      expect(findFailedRefunds(shop, stripe({ taken: 2000, refunded: 2000, refunds: [{ ...own, failed: false }, other] }))).toEqual({ failed: [], unexplained: 0 })
    })

    it("goes by the refund's own name, not by its amount", () => {
      expect(findFailedRefunds(shop, stripe({ taken: 2000, refunds: [{ ...own, record: "ref_else" }] }))).toEqual({ failed: [], unexplained: 2000 })
    })

    it("names nothing when somebody refunded by hand at Stripe: whose money that was is not known", () => {
      expect(findFailedRefunds(shop, stripe({ taken: 2000, refunded: 2000, refunds: [own, refund({ id: "re_hand", amount: 2000, failed: false })] })).failed).toEqual([])
    })
  })
})

describe("the mark", () => {
  const failed: FailedRefund = { refundId: "ref_1", stripeId: "re_1", amount: 1000 }
  const now = new Date("2026-12-29T12:00:00Z")

  it("asks for the refund, on an order with no mark", () => {
    expect(markWithFailedRefund(undefined, failed, now)).toEqual({ credit_lines: 0, captured_unrefunded: 1000, at: now.toISOString(), failed_refunds: ["ref_1"] })
  })

  it("adds to an open amount, once", () => {
    const once = markWithFailedRefund({ credit_lines: 2, captured_unrefunded: 500, at: "x" }, failed, now)
    expect(once).toMatchObject({ credit_lines: 2, captured_unrefunded: 1500, failed_refunds: ["ref_1"] })
    expect(markWithFailedRefund(once, failed, now)).toBeNull()
  })

  it("opens a settled mark for this refund only, and keeps who settled the rest", () => {
    const mark = markWithFailedRefund({ credit_lines: 0, captured_unrefunded: 500, settled_at: "t", settled_by: "Kati", settled_note: "n" }, failed, now)!
    expect(mark).toMatchObject({ captured_unrefunded: 1000, settled_before: [{ amount: 500, settled_at: "t", settled_by: "Kati", settled_note: "n" }] })
    expect(mark).not.toHaveProperty("settled_at")
    expect(mark).not.toHaveProperty("settled_by")
    expect(mark).not.toHaveProperty("settled_note")
  })
})

describe("the round", () => {
  /** A shop and a Stripe with memory: a written-off refund stops counting, a mark stays on its order. */
  const world = (over: { payments?: RefundedPayment[]; views?: Record<string, StripeRefundView | null>; stopAt?: "mark" | "writeOff" } = {}) => {
    const payments = new Map((over.payments ?? [payment()]).map((row) => [row.id, structuredClone(row)]))
    const marks: Record<string, any> = {}
    const steps: string[] = []
    const errors: string[] = []
    const asked: string[] = []
    let since: Date | null = null
    const state = { stopAt: over.stopAt as string | undefined }
    const stop = (step: string) => {
      if (state.stopAt !== step) return
      state.stopAt = undefined
      throw new Error(`cut at ${step}`)
    }
    const ops: FailedRefundOperations = {
      refundedSince: async (from) => {
        since = from
        return structuredClone([...payments.values()])
      },
      load: async (id) => structuredClone(payments.get(id) ?? null),
      atStripe: async (row) => {
        asked.push(row.id)
        const view = over.views ? over.views[row.id] : stripe()
        if (!view) throw new Error("no answer")
        return view
      },
      underPaymentLock: async (orderId, job) => {
        steps.push(`lock ${orderId}`)
        const out = await job()
        steps.push("unlock")
        return out
      },
      markOrder: async (orderId, failed) => {
        stop("mark")
        const next = markWithFailedRefund(marks[orderId], failed, new Date())
        if (next) marks[orderId] = next
        steps.push("mark")
      },
      writeOff: async (row, failed) => {
        stop("writeOff")
        const mine = payments.get(row.id)!
        mine.refunds = mine.refunds.filter((candidate) => candidate.id !== failed.refundId)
        mine.outstanding += failed.amount
        steps.push("writeOff")
      },
      logError: (message) => void errors.push(message),
    }
    return { ops, marks, steps, errors, asked, payments, since: () => since }
  }

  it("marks the order, then writes the record off, under the order's payment lock; the next round has nothing to do", async () => {
    const w = world()
    const report = await checkFailedRefunds(w.ops, { write: true })
    expect(w.steps).toEqual(["lock order_1", "mark", "writeOff", "unlock"])
    expect(w.marks.order_1).toMatchObject({ captured_unrefunded: 33490 })
    expect(report.marked).toEqual([{ orderId: "order_1", paymentId: "pay_1", amount: 33490 }])
    expect(w.errors.join()).toContain("re_1")

    const next = await checkFailedRefunds(w.ops, { write: true })
    expect(next.marked).toEqual([])
    expect(failedRefundSummary(next)).toBeNull()
    expect(w.marks.order_1.captured_unrefunded).toBe(33490)
  })

  it("a settled mark stays settled: the next round does not ask again", async () => {
    const w = world()
    await checkFailedRefunds(w.ops, { write: true })
    w.marks.order_1.settled_at = "t"
    await checkFailedRefunds(w.ops, { write: true })
    expect(w.marks.order_1.settled_at).toBe("t")
  })

  it("read-only: says what it would mark, writes nothing, takes no lock", async () => {
    const w = world()
    const report = await checkFailedRefunds(w.ops, { write: false })
    expect(report.marked).toEqual([{ orderId: "order_1", paymentId: "pay_1", amount: 33490 }])
    expect(w.steps).toEqual([])
    expect(w.marks).toEqual({})
  })

  it.each(["mark", "writeOff"] as const)("cut at %s: never a written-off record without a mark, and the next round finishes it, the amount once", async (stopAt) => {
    const w = world({ stopAt })
    const report = await checkFailedRefunds(w.ops, { write: true })
    expect(report.notWritten).toHaveLength(1)
    expect(report.marked).toEqual([])
    expect(w.payments.get("pay_1")!.refunds).toHaveLength(1)

    const next = await checkFailedRefunds(w.ops, { write: true })
    expect(next.marked).toHaveLength(1)
    expect(w.marks.order_1.captured_unrefunded).toBe(33490)
    expect(w.payments.get("pay_1")!.refunds).toEqual([])
  })

  it("writes nothing for a difference without a failed refund, only says it", async () => {
    const w = world({ views: { pay_1: stripe({ refunds: [] }) } })
    const report = await checkFailedRefunds(w.ops, { write: true })
    expect(w.steps).toEqual([])
    expect(report.unexplained).toEqual([{ orderId: "order_1", paymentId: "pay_1", amount: 33490 }])
    expect(w.errors.join()).toContain("33490")
  })

  it("writes nothing about a payment Stripe is silent on, and counts it; the others are still looked at", async () => {
    const two = payment({ id: "pay_2", orderId: "order_2" })
    const w = world({ payments: [payment(), two], views: { pay_1: null, pay_2: stripe() } })
    const report = await checkFailedRefunds(w.ops, { write: true })
    expect(report.unseen).toEqual(["pay_1"])
    expect(Object.keys(w.marks)).toEqual(["order_2"])
    expect(failedRefundSummary(report)).toContain("2 refunded card payments, NOT SEEN at Stripe 1, marked 1")
  })

  it("stops asking after three unanswered in a row, and counts all of them", async () => {
    const payments = [1, 2, 3, 4, 5].map((n) => payment({ id: `pay_${n}`, orderId: `order_${n}` }))
    const w = world({ payments, views: {} })
    const report = await checkFailedRefunds(w.ops, { write: true })
    expect(w.asked).toHaveLength(3)
    expect(report.unseen).toHaveLength(5)
    expect(w.marks).toEqual({})
  })

  it("writes nothing when the money went back between the look and the lock", async () => {
    const w = world()
    let reads = 0
    const atStripe = w.ops.atStripe
    w.ops.atStripe = async (row) => (++reads === 1 ? atStripe(row) : stripe({ refunded: 33490, refunds: [refund({ failed: false })] }))
    const report = await checkFailedRefunds(w.ops, { write: true })
    expect(report.marked).toEqual([])
    expect(w.marks).toEqual({})
  })

  it("looks back over the period", async () => {
    const w = world()
    await checkFailedRefunds(w.ops, { write: false, now: new Date("2026-12-29T03:50:00Z") })
    expect(w.since()).toEqual(new Date(Date.parse("2026-12-29T03:50:00Z") - FAILED_REFUND_LOOK_BACK_DAYS * 86_400_000))
  })
})
