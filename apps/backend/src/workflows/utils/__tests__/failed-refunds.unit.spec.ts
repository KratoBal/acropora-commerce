import {
  checkFailedRefunds,
  FAILED_REFUND_LOOK_BACK_DAYS,
  failedRefundSummary,
  findFailedRefunds,
  markWithFailedRefund,
  type FailedRefund,
  type FailedRefundOperations,
  type FailedRefundOrder,
  type RefundedPayment,
  type StripeRefundFacts,
  type StripeRefundView,
} from "../failed-refunds"

/*
  WHAT TURNS IT RED: a refund that went through taken for a failed one; a failed refund somebody made good at Stripe asked for again; a plain
  difference written on the order; a write while Stripe is silent; the record written off without the mark; an amount added twice after a
  round cut in half; a LIVE order given a mark or a changed record; more asked for than what is kept; money a person sent back asked again.
*/
const payment = (over: Partial<RefundedPayment> = {}): RefundedPayment => ({
  id: "pay_1",
  orderId: "order_1",
  intentId: "pi_1",
  shared: false,
  outstanding: 0,
  refunds: [{ id: "ref_1", amount: 33490, createdAt: 1000 }],
  noted: [],
  handSettled: 0,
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
    expect(findFailedRefunds(payment(), stripe())).toEqual({ failed: [{ refundId: "ref_1", stripeId: "re_1", amount: 33490 }], unexplained: 0, hidden: [] })
  })

  it("finds nothing when the refund went through, or waits", () => {
    expect(findFailedRefunds(payment(), stripe({ refunded: 33490, refunds: [refund({ failed: false })] }))).toEqual({ failed: [], unexplained: 0, hidden: [] })
  })

  it("finds nothing when a person sent the money back at Stripe after the failure", () => {
    expect(findFailedRefunds(payment(), stripe({ refunded: 33490, refunds: [refund({ id: "re_2", failed: false }), refund()] }))).toEqual({
      failed: [],
      unexplained: 0,
      hidden: [],
    })
  })

  it("only signals a difference no failed refund explains", () => {
    expect(findFailedRefunds(payment(), stripe({ refunds: [] }))).toEqual({ failed: [], unexplained: 33490, hidden: [] })
    // a failed refund of another amount is not the shop's
    expect(findFailedRefunds(payment(), stripe({ refunds: [refund({ amount: 5000 })] }))).toEqual({ failed: [], unexplained: 33490, hidden: [] })
  })

  it("does not name a failed refund whose money only came back in part", () => {
    expect(findFailedRefunds(payment(), stripe({ refunded: 30000, refunds: [refund(), refund({ id: "re_2", amount: 30000, failed: false })] }))).toEqual({
      failed: [],
      unexplained: 3490,
      hidden: [],
    })
  })

  it("says nothing when Stripe has LESS than the shop thinks (a refund started at Stripe)", () => {
    expect(findFailedRefunds(payment({ outstanding: 33490, refunds: [] }), stripe({ refunded: 33490, refunds: [refund({ failed: false })] }))).toEqual({
      failed: [],
      unexplained: 0,
      hidden: [],
    })
  })

  // 10000 taken; the shop sent 2000, a person the other 8000; then the 2000 failed
  it("a failure on an order with a hand settlement: found beside a bank transfer, only signalled beside a refund at Stripe", () => {
    const shop = payment({ outstanding: 8000, refunds: [{ id: "ref_1", amount: 2000, createdAt: 1000 }], handSettled: 8000 })
    const back = refund({ amount: 2000 })
    const name = { refundId: "ref_1", stripeId: "re_1", amount: 2000 }
    expect(findFailedRefunds(shop, stripe({ taken: 10000, refunds: [back] }))).toEqual({ failed: [name], unexplained: 0, hidden: [] })
    const atStripe = stripe({ taken: 10000, refunded: 8000, refunds: [back, refund({ id: "re_hand", amount: 8000, failed: false })] })
    expect(findFailedRefunds(shop, atStripe)).toEqual({ failed: [], unexplained: 0, hidden: [name] })
  })

  it("does not take the hold's released part for money that is here, or for a refund", () => {
    const released = refund({ id: "re_rel", amount: 400, failed: false })
    const facts = { taken: 600, released: 400, refunds: [released, refund({ amount: 600 })] }
    const shop = payment({ refunds: [{ id: "ref_1", amount: 600, createdAt: 1000 }] })
    expect(findFailedRefunds(shop, stripe({ ...facts, refunded: 400 })).failed).toEqual([{ refundId: "ref_1", stripeId: "re_1", amount: 600 }])
    expect(findFailedRefunds(shop, stripe({ ...facts, refunded: 1000, refunds: [released, refund({ amount: 600, failed: false })] }))).toEqual({
      failed: [],
      unexplained: 0,
      hidden: [],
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
    expect(findFailedRefunds(shop, facts)).toEqual({ failed: [{ refundId: "ref_new", stripeId: "re_1", amount: 1000 }], unexplained: 0, hidden: [] })
  })

  describe("on a mixed cart's intent", () => {
    const shop = payment({ shared: true, refunds: [{ id: "ref_1", amount: 2000, createdAt: 1000 }] })
    const own = refund({ amount: 2000, payment: "pay_1", record: "ref_1" })
    const other = refund({ id: "re_other", amount: 5000, payment: "pay_2", record: "ref_9" })

    it("reads the own part only", () => {
      expect(findFailedRefunds(shop, stripe({ taken: 2000, refunds: [own] })).failed).toHaveLength(1)
      // the other order's refund went out, and the other order's refund failed: neither is this order's
      expect(findFailedRefunds(shop, stripe({ taken: 2000, refunded: 5000, refunds: [own, { ...other, failed: false }] })).failed).toHaveLength(1)
      expect(findFailedRefunds(shop, stripe({ taken: 2000, refunded: 2000, refunds: [{ ...own, failed: false }, other] }))).toEqual({ failed: [], unexplained: 0, hidden: [] })
    })

    it("goes by the refund's own name, not by its amount", () => {
      expect(findFailedRefunds(shop, stripe({ taken: 2000, refunds: [{ ...own, record: "ref_else" }] }))).toEqual({ failed: [], unexplained: 2000, hidden: [] })
    })

    it("names nothing when somebody refunded by hand at Stripe, but says that it is covered up", () => {
      const byHand = stripe({ taken: 2000, refunded: 2000, refunds: [own, refund({ id: "re_hand", amount: 2000, failed: false })] })
      expect(findFailedRefunds(shop, byHand)).toEqual({ failed: [], unexplained: 0, hidden: [{ refundId: "ref_1", stripeId: "re_1", amount: 2000 }] })
      // a plain payment's hand refund is its own: it was put right
      expect(findFailedRefunds(payment({ refunds: shop.refunds }), byHand).hidden).toEqual([])
    })
  })
})

describe("the mark of a called-off order", () => {
  const failed: FailedRefund = { refundId: "ref_1", stripeId: "re_1", amount: 1000 }
  const now = new Date("2026-12-29T12:00:00Z")
  const note = { refund_id: "ref_1", stripe_id: "re_1", payment_id: "pay_1", amount: 1000, shared: false, at: "x" }
  /** 5000 taken and refunded in full; the 1000 of `ref_1` came back. */
  const order = (over: Partial<FailedRefundOrder> = {}): FailedRefundOrder => ({
    calledOff: true,
    captured: 5000,
    refunds: [
      { id: "ref_1", amount: 1000 },
      { id: "ref_2", amount: 4000 },
    ],
    mark: undefined,
    notes: [],
    ...over,
  })

  it("asks for the refund, on an order with no mark", () => {
    expect(markWithFailedRefund(order(), failed, now)).toEqual({ credit_lines: 0, captured_unrefunded: 1000, at: now.toISOString(), failed_refunds: ["ref_1"] })
  })

  it("adds to an open amount, once", () => {
    const open = order({ captured: 5500, mark: { credit_lines: 2, captured_unrefunded: 500, at: "x" } })
    const once = markWithFailedRefund(open, failed, now)
    expect(once).toMatchObject({ credit_lines: 2, captured_unrefunded: 1500, failed_refunds: ["ref_1"] })
    expect(markWithFailedRefund({ ...open, mark: once }, failed, now)).toBeNull()
  })

  it("opens a settled mark for this refund only, and keeps who settled the rest", () => {
    const settled = { credit_lines: 0, captured_unrefunded: 500, settled_at: "t", settled_by: "Kati", settled_note: "n" }
    const mark = markWithFailedRefund(order({ captured: 5500, mark: settled }), failed, now)!
    expect(mark).toMatchObject({ captured_unrefunded: 1000, settled_before: [{ amount: 500, settled_at: "t", settled_by: "Kati", settled_note: "n" }] })
    expect(mark).not.toHaveProperty("settled_at")
    expect(mark).not.toHaveProperty("settled_by")
    expect(mark).not.toHaveProperty("settled_note")
  })

  it("never asks for more than what is kept: what was refunded again, or sent back by a person, is not in it", () => {
    // refunded again from the shop admin while the order was live: 5000 taken, 600 kept
    const again = order({ refunds: [...order().refunds.slice(0, 1), { id: "ref_3", amount: 4400 }] })
    expect(markWithFailedRefund(again, failed, now)).toMatchObject({ captured_unrefunded: 600 })
    // a person sent 700 back
    const partly = order({ mark: { captured_unrefunded: 700, settled_at: "t" } })
    expect(markWithFailedRefund(partly, failed, now)).toMatchObject({ captured_unrefunded: 300, settled_before: [{ amount: 700 }] })
  })

  it("nothing kept: lists the refund and asks for nothing, a settled mark stays settled", () => {
    const settled = { captured_unrefunded: 1000, settled_at: "t", settled_by: "Kati" }
    expect(markWithFailedRefund(order({ mark: settled }), failed, now)).toEqual({ ...settled, failed_refunds: ["ref_1"] })
  })

  it("the same money failing twice is asked for once: 3000, not 6000", () => {
    const third = (id: string): FailedRefund => ({ refundId: id, stripeId: `re_${id}`, amount: 3000 })
    // 3000 taken; both refunds of it failed, both records still count
    let facts = order({ captured: 3000, refunds: [{ id: "a", amount: 3000 }, { id: "b", amount: 3000 }] })
    facts = { ...facts, mark: markWithFailedRefund(facts, third("a"), now) }
    expect(markWithFailedRefund(facts, third("b"), now)).toMatchObject({ captured_unrefunded: 3000, failed_refunds: ["a", "b"] })
  })

  it("the record of a failed refund a cut round left behind does not lower what is kept", () => {
    const facts = order({ captured: 6000, refunds: [{ id: "a", amount: 3000 }, { id: "ref_1", amount: 1000 }], mark: { captured_unrefunded: 3000, failed_refunds: ["a"] } })
    expect(markWithFailedRefund(facts, failed, now)).toMatchObject({ captured_unrefunded: 4000 })
  })

  it("says that it was told before, as long as that part is open", () => {
    const mark = markWithFailedRefund(order({ notes: [note] }), failed, now)!
    expect(mark.noted_before).toBe(true)
    expect(markWithFailedRefund(order(), failed, now)).not.toHaveProperty("noted_before")
    const next: FailedRefund = { refundId: "ref_2", stripeId: "re_2", amount: 4000 }
    expect(markWithFailedRefund(order({ mark }), next, now)).toMatchObject({ captured_unrefunded: 5000, noted_before: true })
    // that part was settled: the new one was not told before
    expect(markWithFailedRefund(order({ mark: { ...mark, settled_at: "t" } }), next, now)).not.toHaveProperty("noted_before")
  })
})

describe("the round", () => {
  /** A shop and a Stripe with memory: a written-off refund stops counting, a mark stays on its order. */
  const world = (over: { payments?: RefundedPayment[]; views?: Record<string, StripeRefundView | null>; stopAt?: "mark" | "writeOff"; live?: boolean } = {}) => {
    const payments = new Map((over.payments ?? [payment()]).map((row) => [row.id, structuredClone(row)]))
    const marks: Record<string, any> = {}
    const notes: Record<string, any[]> = {}
    const order = { live: !!over.live }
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
    const seen = (row: RefundedPayment) => ({
      ...structuredClone(row),
      noted: (notes[row.orderId] ?? []).filter((note) => note.payment_id === row.id).map((note) => note.refund_id),
    })
    const ops: FailedRefundOperations = {
      refundedSince: async (from) => {
        since = from
        return [...payments.values()].map(seen)
      },
      load: async (id) => (payments.has(id) ? seen(payments.get(id)!) : null),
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
      loadOrder: async (orderId) => {
        const mine = [...payments.values()].filter((row) => row.orderId === orderId)
        const refunds = mine.flatMap((row) => row.refunds)
        const back = refunds.reduce((all, row) => all + row.amount, 0)
        return structuredClone({
          calledOff: !order.live,
          captured: mine.reduce((all, row) => all + row.outstanding, back),
          refunds,
          mark: marks[orderId],
          notes: notes[orderId] ?? [],
        })
      },
      writeOrder: async (orderId, data) => {
        if (data.mark) stop("mark")
        if (data.mark) marks[orderId] = data.mark
        if (data.notes) notes[orderId] = data.notes
        steps.push(Object.keys(data).join("+"))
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
    return { ops, marks, notes, order, steps, errors, asked, payments, since: () => since }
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

  describe("on a live order", () => {
    it("notes it with the amount and Stripe's id, once; no mark, no record touched", async () => {
      const w = world({ live: true })
      const report = await checkFailedRefunds(w.ops, { write: true, now: new Date("2026-12-29T03:50:00Z") })
      expect(w.steps).toEqual(["lock order_1", "notes", "unlock"])
      expect(w.notes.order_1).toEqual([
        { refund_id: "ref_1", stripe_id: "re_1", payment_id: "pay_1", amount: 33490, shared: false, at: "2026-12-29T03:50:00.000Z" },
      ])
      expect(w.marks).toEqual({})
      expect(w.payments.get("pay_1")).toMatchObject({ outstanding: 0, refunds: [{ id: "ref_1" }] })
      expect(report).toMatchObject({ marked: [], noted: [{ orderId: "order_1", paymentId: "pay_1", amount: 33490 }] })
      expect(w.errors.join()).toMatch(/re_1.*Do not refund it again/)

      const next = await checkFailedRefunds(w.ops, { write: true })
      expect(next.noted).toEqual([])
      expect(failedRefundSummary(next)).toBeNull()
      expect(w.notes.order_1).toHaveLength(1)
    })

    it("read-only: says it would be noted, not marked", async () => {
      const w = world({ live: true })
      const report = await checkFailedRefunds(w.ops, { write: false })
      expect(report).toMatchObject({ marked: [], noted: [{ amount: 33490 }] })
      expect(w.steps).toEqual([])
    })

    it("called off later: the next round marks it, says it was told before, and the note goes with the mark in one write", async () => {
      const w = world({ live: true })
      await checkFailedRefunds(w.ops, { write: true })
      w.order.live = false
      w.steps.length = 0
      const report = await checkFailedRefunds(w.ops, { write: true })
      expect(w.steps).toEqual(["lock order_1", "mark+notes", "writeOff", "unlock"])
      expect(w.marks.order_1).toMatchObject({ captured_unrefunded: 33490, noted_before: true })
      expect(w.notes.order_1).toEqual([])
      expect(report.marked).toHaveLength(1)
    })

    it("the state counts inside the lock: called off between the look and the lock, it is marked; reopened, it is noted", async () => {
      for (const live of [true, false]) {
        const w = world({ live })
        const under = w.ops.underPaymentLock
        w.ops.underPaymentLock = async (orderId, job) => {
          w.order.live = !live
          return under(orderId, job)
        }
        const report = await checkFailedRefunds(w.ops, { write: true })
        expect([report.marked.length, report.noted.length]).toEqual(live ? [1, 0] : [0, 1])
      }
    })

    it("put right at Stripe: the note goes", async () => {
      const views: Record<string, StripeRefundView> = { pay_1: stripe() }
      const w = world({ live: true, views })
      await checkFailedRefunds(w.ops, { write: true })
      views.pay_1 = stripe({ refunded: 33490, refunds: [refund(), refund({ id: "re_2", failed: false })] })
      await checkFailedRefunds(w.ops, { write: true })
      expect(w.notes.order_1).toEqual([])
      expect(w.marks).toEqual({})
    })

    it("put right in part, or covered up on a mixed cart: the note stays", async () => {
      const own = refund({ payment: "pay_1", record: "ref_1" })
      for (const [shared, now] of [
        [false, stripe({ refunded: 10000, refunds: [refund(), refund({ id: "re_2", amount: 10000, failed: false })] })],
        [true, stripe({ refunded: 33490, refunds: [own, refund({ id: "re_2", failed: false })] })],
      ] as const) {
        const views: Record<string, StripeRefundView> = { pay_1: stripe({ refunds: [own] }) }
        const w = world({ live: true, views, payments: [payment({ shared })] })
        await checkFailedRefunds(w.ops, { write: true })
        views.pay_1 = now
        w.errors.length = 0
        await checkFailedRefunds(w.ops, { write: true })
        expect(w.notes.order_1).toHaveLength(1)
        expect(w.errors.join()).toContain(shared ? "money sent back by hand covers it up" : "no failed refund explains it")
      }
    })

    it("a note on another payment of the order is left alone", async () => {
      const w = world({ live: true, views: { pay_1: stripe({ refunded: 33490, refunds: [refund({ failed: false })] }), pay_2: stripe() }, payments: [payment({ id: "pay_2" }), payment()] })
      w.notes.order_1 = [{ refund_id: "ref_1", stripe_id: "re_1", payment_id: "pay_1", amount: 33490, shared: false, at: "x" }]
      w.payments.get("pay_2")!.refunds = [{ id: "ref_2", amount: 33490, createdAt: 1000 }]
      await checkFailedRefunds(w.ops, { write: true })
      expect(w.notes.order_1.map((note) => note.payment_id)).toEqual(["pay_2"])
    })
  })
})
