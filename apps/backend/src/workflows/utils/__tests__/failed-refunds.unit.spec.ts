import {
  type NoteSettlement,
  checkFailedRefunds,
  FAILED_REFUND_LOOK_BACK_DAYS,
  failedRefundSummary,
  findFailedRefunds,
  markWithFailedRefund,
  reopenNote,
  sentParts,
  settleNote,
  lookedForFirst,
  toldPairs,
  writtenOffAtStripe,
  findPendingRefunds,
  type FailedRefund,
  type FailedRefundNote,
  type FailedRefundOperations,
  type FailedRefundOrder,
  type PendingRefund,
  type RefundedPayment,
  type StripeRefundFacts,
  type StripeRefundView,
} from "../failed-refunds"
import { handSettledAmount } from "../hand-refund-mark"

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

  // measured on a real database (card a8daad20). RED when: money a person sent at Stripe, which failed too, is taken for a refund of the shop: for the good one, or instead of the failed one
  it("a refund a person made at Stripe has no record of the shop, whichever Stripe lists first", () => {
    const rows = [
      { id: "ref_good", amount: 1000, createdAt: 900_000 },
      { id: "ref_bad", amount: 1000, createdAt: 1000 },
    ]
    const good = refund({ id: "re_good", amount: 1000, createdAt: 901_000, failed: false })
    const bad = refund({ id: "re_bad", amount: 1000, createdAt: 2000 })
    const hand = refund({ id: "re_hand", amount: 1000, createdAt: 800_000 })
    const shop = payment({ outstanding: 3000, refunds: rows, handSettled: 1000 })
    for (const refunds of [[good, bad, hand], [hand, good, bad]])
      expect(findFailedRefunds(shop, stripe({ taken: 5000, refunded: 1000, refunds }))).toEqual({
        failed: [{ refundId: "ref_bad", stripeId: "re_bad", amount: 1000 }],
        unexplained: 0,
        hidden: [],
      })
    // the failed one written off since: the good one stays alone with its own
    const over = payment({ outstanding: 4000, refunds: rows.slice(0, 1), handSettled: 1000, writtenOff: ["re_bad"] })
    expect(findFailedRefunds(over, stripe({ taken: 5000, refunded: 1000, refunds: [hand, good, bad] }))).toEqual({ failed: [], unexplained: 0, hidden: [] })
  })

  // RED when: both failures are put on the same refund of the shop, and the other one is never said
  it("two refunds of the same amount, both failed: each has its own record, even if one is the nearest to both", () => {
    const shop = payment({
      outstanding: 3000,
      refunds: [
        { id: "ref_old", amount: 1000, createdAt: 1000 },
        { id: "ref_new", amount: 1000, createdAt: 900_000 },
      ],
    })
    const facts = stripe({ taken: 5000, refunds: [refund({ amount: 1000, createdAt: 900_000 }), refund({ id: "re_2", amount: 1000, createdAt: 800_000 })] })
    expect(findFailedRefunds(shop, facts).failed.map((one) => [one.refundId, one.stripeId])).toEqual([["ref_new", "re_1"], ["ref_old", "re_2"]])
  })

  // barracuda 86183. RED when: a failure whose story is over takes a good refund of the same amount for the failed one
  it("two refunds of the same amount: the failed one is named by its time, and one written off is not looked for again", () => {
    const rows = [
      { id: "ref_good", amount: 1000, createdAt: 900_000 },
      { id: "ref_bad", amount: 1000, createdAt: 1000 },
    ]
    const good = refund({ id: "re_good", amount: 1000, createdAt: 900_000, failed: false })
    const bad = refund({ id: "re_bad", amount: 1000, createdAt: 1000 })
    // a person sent 1000 at Stripe: it covers the failure up
    const covered = stripe({ taken: 5000, refunded: 2000, refunds: [good, bad, refund({ id: "re_hand", amount: 1000, failed: false })] })
    const shop = payment({ outstanding: 3000, refunds: rows, handSettled: 1000 })
    expect(findFailedRefunds(shop, covered)).toEqual({ failed: [], unexplained: 0, hidden: [{ refundId: "ref_bad", stripeId: "re_bad", amount: 1000 }] })
    // written off: its record is gone, the shop counts the money as here
    const over = payment({ outstanding: 4000, refunds: rows.slice(0, 1), handSettled: 1000, writtenOff: ["re_bad"] })
    expect(findFailedRefunds(over, stripe({ taken: 5000, refunded: 1000, refunds: [good, bad] }))).toEqual({ failed: [], unexplained: 0, hidden: [] })
    // and with money missing for a reason of its own, the good refund is not the one to blame
    const short = payment({ outstanding: 3000, refunds: rows.slice(0, 1), writtenOff: ["re_bad"] })
    expect(findFailedRefunds(short, stripe({ taken: 5000, refunded: 1000, refunds: [good, bad] }))).toEqual({ failed: [], unexplained: 1000, hidden: [] })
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
    expect(markWithFailedRefund(order(), failed, now)).toEqual({ credit_lines: 0, captured_unrefunded: 1000, at: now.toISOString(), failed_refunds: ["ref_1"], failed_at_stripe: { ref_1: "re_1" } })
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
    expect(markWithFailedRefund(order({ mark: settled }), failed, now)).toEqual({ ...settled, failed_refunds: ["ref_1"], failed_at_stripe: { ref_1: "re_1" } })
  })

  it("the same money failing twice is asked for once: 3000, not 6000", () => {
    const third = (id: string): FailedRefund => ({ refundId: id, stripeId: `re_${id}`, amount: 3000 })
    // 3000 taken; both refunds of it failed, both records still count
    let facts = order({ captured: 3000, refunds: [{ id: "a", amount: 3000 }, { id: "b", amount: 3000 }] })
    facts = { ...facts, mark: markWithFailedRefund(facts, third("a"), now) }
    expect(markWithFailedRefund(facts, third("b"), now)).toMatchObject({ captured_unrefunded: 3000, failed_refunds: ["a", "b"], failed_at_stripe: { a: "re_a", b: "re_b" } })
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

const note3000 = (): FailedRefundNote => ({ refund_id: "ref_1", stripe_id: "re_1", payment_id: "pay_1", amount: 3000, shared: false, at: "x", covered: false })

describe("the round", () => {
  /** A shop and a Stripe with memory: a written-off refund stops counting, a mark stays on its order. */
  const world = (over: { payments?: RefundedPayment[]; views?: Record<string, StripeRefundView | null>; stopAt?: "mark" | "writeOff"; live?: boolean } = {}) => {
    const payments = new Map((over.payments ?? [payment()]).map((row) => [row.id, structuredClone(row)]))
    const marks: Record<string, any> = {}
    const notes: Record<string, any[]> = {}
    const pending: Record<string, PendingRefund[]> = {}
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
      writtenOff: writtenOffAtStripe(marks[row.orderId], row.refunds),
      first: lookedForFirst(marks[row.orderId], notes[row.orderId] ?? []),
      told: toldPairs(marks[row.orderId], notes[row.orderId] ?? []),
      handSettled: row.handSettled + handSettledAmount(marks[row.orderId]),
      noted: (notes[row.orderId] ?? []).filter((note) => note.payment_id === row.id).map((note) => note.refund_id),
      waiting: (pending[row.orderId] ?? []).filter((one) => one.payment_id === row.id).map((one) => one.stripe_id),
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
          pending: pending[orderId] ?? [],
        })
      },
      writeOrder: async (orderId, data) => {
        if (data.mark) stop("mark")
        if (data.mark) marks[orderId] = data.mark
        if (data.notes) notes[orderId] = data.notes
        if (data.pending) pending[orderId] = [...data.pending]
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
    return { ops, marks, notes, pending, order, steps, errors, asked, payments, since: () => since }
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

  /*
    A REFUND STILL WAITING AT STRIPE (card 2525e000). RED when: nobody is told that the customer has nothing yet; the sign stays after the money
    went; one that failed stands on the order as waiting too ("do not send it by hand") beside the mark that asks for it by hand; an order is
    written every night for nothing; the other order of a mixed cart is given a refund that is not known to be its own.
  */
  describe("a refund that waits at Stripe", () => {
    const waits = (over: Partial<StripeRefundFacts> = {}) => refund({ failed: false, pending: true, ...over })
    const WAITING = { stripe_id: "re_1", refund_id: null, payment_id: "pay_1", amount: 33490, shared: false, since: new Date(1000).toISOString() }
    const waitingWorld = (live: boolean) => {
      const views: Record<string, StripeRefundView | null> = { pay_1: stripe({ refunded: 33490, refunds: [waits({ reason: "insufficient_funds" })] }) }
      return { ...world({ views, live }), views }
    }

    it.each([true, false])("is listed on its order once, and taken off when it went (live order: %s)", async (live) => {
      const w = waitingWorld(live)
      const report = await checkFailedRefunds(w.ops, { write: true })
      expect(w.pending.order_1).toEqual([{ ...WAITING, reason: "insufficient_funds" }])
      expect(w.steps).toEqual(["lock order_1", "pending", "unlock"])
      expect(report).toMatchObject({ pending: [{ orderId: "order_1", paymentId: "pay_1", amount: 33490 }], marked: [], noted: [] })
      expect(failedRefundSummary(report)).toContain("waiting at Stripe 1")
      expect(w.errors.join()).toContain("do NOT send the money by hand")

      const next = await checkFailedRefunds(w.ops, { write: true })
      expect(next.pending).toEqual([])
      expect(w.errors).toHaveLength(1)
      expect(w.steps.filter((step) => step === "pending")).toHaveLength(1)

      w.views.pay_1 = null
      await checkFailedRefunds(w.ops, { write: true })
      expect(w.pending.order_1).toHaveLength(1)

      w.views.pay_1 = stripe({ refunded: 33490, refunds: [refund({ failed: false })] })
      await checkFailedRefunds(w.ops, { write: true })
      expect(w.pending.order_1).toEqual([])
    })

    it.each([true, false])("failed since: the sign goes in the same write that says so (live order: %s)", async (live) => {
      const w = waitingWorld(live)
      await checkFailedRefunds(w.ops, { write: true })
      w.steps.length = 0
      w.views.pay_1 = stripe()
      await checkFailedRefunds(w.ops, { write: true })
      expect(w.pending.order_1).toEqual([])
      expect(w.steps).toEqual(live ? ["lock order_1", "notes+pending", "unlock"] : ["lock order_1", "mark+pending", "writeOff", "unlock"])
    })

    it("read-only: says it, writes nothing", async () => {
      const w = waitingWorld(true)
      expect((await checkFailedRefunds(w.ops, { write: false })).pending).toHaveLength(1)
      expect([w.steps, w.errors, w.pending]).toEqual([[], [], {}])
    })

    it("leaves the sign of the order's other payment alone", async () => {
      const w = waitingWorld(true)
      const other = { ...WAITING, stripe_id: "re_other", payment_id: "pay_other" }
      w.pending.order_1 = [other]
      await checkFailedRefunds(w.ops, { write: true })
      expect(w.pending.order_1).toEqual([other, { ...WAITING, reason: "insufficient_funds" }])
    })

    it("on a mixed cart: each order its own, and one that names nobody on neither, only logged, once", async () => {
      const rows = [1, 2].map((n) => payment({ id: `pay_${n}`, orderId: `order_${n}`, shared: true, outstanding: 1000, refunds: [] }))
      const view = stripe({
        taken: 1000,
        refunded: 700,
        refunds: [waits({ id: "re_own", amount: 400, payment: "pay_1", record: "ref_9" }), waits({ id: "re_nobody", amount: 300 })],
      })
      const w = world({ payments: rows, views: { pay_1: view, pay_2: view }, live: true })
      await checkFailedRefunds(w.ops, { write: true })
      expect(w.pending).toEqual({ order_1: [{ ...WAITING, stripe_id: "re_own", refund_id: "ref_9", amount: 400, shared: true }] })
      expect(w.errors.filter((line) => line.includes("re_nobody"))).toHaveLength(1)
      expect(w.errors.find((line) => line.includes("re_nobody"))).toContain("pi_1")
    })

    it("one that failed is not waiting, and the record told before is kept", () => {
      const facts = stripe({ refunds: [waits({ failed: true }), waits({ id: "re_2" })] })
      expect(findPendingRefunds(payment({ told: { re_2: "ref_2" } }), facts).pending).toEqual([{ ...WAITING, stripe_id: "re_2", refund_id: "ref_2" }])
    })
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
    // a refund that waited for an empty balance may fail after some 45 days
    expect(FAILED_REFUND_LOOK_BACK_DAYS).toBeGreaterThanOrEqual(60)
  })

  describe("on a live order", () => {
    it("notes it with the amount and Stripe's id, once; no mark, no record touched", async () => {
      const w = world({ live: true })
      const report = await checkFailedRefunds(w.ops, { write: true, now: new Date("2026-12-29T03:50:00Z") })
      expect(w.steps).toEqual(["lock order_1", "notes", "unlock"])
      expect(w.notes.order_1).toEqual([
        { refund_id: "ref_1", stripe_id: "re_1", payment_id: "pay_1", amount: 33490, shared: false, at: "2026-12-29T03:50:00.000Z", covered: false },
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
        expect(w.notes.order_1[0].covered).toBe(shared)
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

  /*
    A PERSON PUTS IT RIGHT (card a8daad20, barracuda 86183 and 86185). RED when: money a person sent is asked for again after the call-off;
    money refunded in the shop, or only looked at, lowers what the customer is owed; a covered failure stays in the log only, or stays
    covered when the covering money fails too; an answer about the other state keeps the note silent; a settled note vanishes.
  */
  describe("a person settles the note", () => {
    const say = (w: ReturnType<typeof world>, how: NoteSettlement["how"]) => {
      const note = w.notes.order_1[0] as FailedRefundNote
      const ref = { refund_id: note.refund_id, stripe_id: note.stripe_id, covered: !!note.covered }
      const next = settleNote(w.notes.order_1, { ...ref, how, by: "Kati", reason: "utalva" }, new Date("2026-12-30T10:00:00Z"))
      if (!Array.isArray(next)) throw new Error(String(next))
      w.notes.order_1 = next
      return ref
    }
    const round = (w: ReturnType<typeof world>) => checkFailedRefunds(w.ops, { write: true })
    const PART = { amount: 33490, settled_at: "2026-12-30T10:00:00.000Z", settled_by: "Kati", settled_note: "utalva" }

    it("sent, then called off: the mark has it as settled, asks for nothing, and the later rounds say nothing", async () => {
      const w = world({ live: true })
      await round(w)
      say(w, "transferred")
      expect((await round(w)).noted).toEqual([])
      expect(w.notes.order_1).toHaveLength(1)
      w.order.live = false
      await round(w)
      expect(w.marks.order_1).toEqual({ settled_before: [PART], failed_refunds: ["ref_1"], failed_at_stripe: { ref_1: "re_1" } })
      expect(w.notes.order_1).toEqual([])
      expect(w.payments.get("pay_1")).toMatchObject({ outstanding: 33490, refunds: [] })
      w.errors.length = 0
      expect(failedRefundSummary(await round(w))).toBeNull()
      expect([w.errors, w.notes.order_1]).toEqual([[], []])
    })

    it("sent, then closed with an open parcel: only what the close kept is asked for, not the sent part inside it", async () => {
      // 10000 taken, 3000 refunded and sent back by the bank, 7000 still here when it was closed
      const w = world({ live: true, payments: [payment({ outstanding: 7000, refunds: [{ id: "ref_1", amount: 3000, createdAt: 1000 }] })], views: { pay_1: stripe({ taken: 10000, refunds: [refund({ amount: 3000 })] }) } })
      await round(w)
      say(w, "transferred")
      w.order.live = false
      await round(w)
      expect(w.marks.order_1).not.toHaveProperty("captured_unrefunded")
      const closed = world({ payments: [payment({ outstanding: 7000, refunds: [{ id: "ref_1", amount: 3000, createdAt: 1000 }] })], views: { pay_1: stripe({ taken: 10000, refunds: [refund({ amount: 3000 })] }) } })
      closed.notes.order_1 = structuredClone([{ ...note3000(), settled: { how: "transferred", amount: 3000, at: "t", by: "Kati", reason: "r" } }])
      closed.marks.order_1 = { credit_lines: 1, captured_unrefunded: 7000, at: "x" }
      await round(closed)
      expect(closed.marks.order_1).toMatchObject({ captured_unrefunded: 7000, settled_before: [{ amount: 3000 }] })
    })

    // barracuda 86243. RED when: money sent at Stripe that fails as the first did leaves the note silent, or is taken off what the call-off asks for
    it.each([true, false])("sent back at Stripe, and that fails too (live when it does: %s): it speaks again, and all of it is asked for", async (live) => {
      const views: Record<string, StripeRefundView> = { pay_1: stripe() }
      const w = world({ live: true, views })
      await round(w)
      say(w, "at_stripe")
      const hand = refund({ id: "re_hand", createdAt: 900_000 })
      views.pay_1 = stripe({ refunded: 33490, refunds: [{ ...hand, failed: false }, refund()] })
      w.errors.length = 0
      await round(w)
      // gone at Stripe is what was said: no alarm, and the settlement stays
      expect([w.errors, w.notes.order_1.map((note) => note.settled?.how)]).toEqual([[], ["at_stripe"]])

      w.order.live = live
      views.pay_1 = stripe({ refunds: [hand, refund()] })
      const report = await round(w)
      if (live) {
        expect(report.noted).toHaveLength(1)
        expect(w.notes.order_1).toMatchObject([{ refund_id: "ref_1", covered: false, settled_before: [{ how: "at_stripe" }] }])
        expect(w.notes.order_1[0]).not.toHaveProperty("settled")
        w.order.live = false
        await round(w)
      }
      expect(w.marks.order_1).toMatchObject({ captured_unrefunded: 33490, failed_refunds: ["ref_1"] })
      expect(w.marks.order_1).not.toHaveProperty("settled_before")
    })

    // RED when: one of two equal failures, sent again at Stripe, takes the other one's note with it
    it.each([0, 1])("two equal failures, one sent back at Stripe (the note settled: %s): the other is still said, once", async (which) => {
      const rows = [
        { id: "ref_1", amount: 1000, createdAt: 1000 },
        { id: "ref_2", amount: 1000, createdAt: 500_000 },
      ]
      const failures = [refund({ amount: 1000, createdAt: 1000 }), refund({ id: "re_2", amount: 1000, createdAt: 500_000 })]
      const views: Record<string, StripeRefundView> = { pay_1: stripe({ taken: 10000, refunds: failures }) }
      const w = world({ live: true, payments: [payment({ outstanding: 8000, refunds: rows })], views })
      await round(w)
      expect(w.notes.order_1).toHaveLength(2)
      const { refund_id, stripe_id } = w.notes.order_1[which] as FailedRefundNote
      w.notes.order_1 = settleNote(w.notes.order_1, { refund_id, stripe_id, covered: false, how: "at_stripe", by: "Kati", reason: "r" }, new Date("2026-12-30T10:00:00Z")) as FailedRefundNote[]
      views.pay_1 = stripe({ taken: 10000, refunded: 1000, refunds: [refund({ id: "re_hand", amount: 1000, createdAt: 900_000, failed: false }), ...failures] })
      await round(w)
      await round(w)
      expect(w.notes.order_1.filter((note) => !note.settled)).toHaveLength(1)
      w.order.live = false
      await round(w)
      expect(w.marks.order_1).toMatchObject({ captured_unrefunded: 1000 })
      expect(w.marks.order_1).not.toHaveProperty("settled_before")
    })

    // barracuda 86298. RED when: of two equal failures the nearer in time is named, not the one that went by transfer: the customer is paid twice
    it.each([
      [0, "live", "at_stripe"],
      [1, "live", "at_stripe"],
      [0, "called off", "at_stripe"],
      [1, "called off", "at_stripe"],
      [0, "live", null],
      [1, "live", null],
      [0, "called off", null],
      [1, "called off", null],
    ] as const)("two equal failures, number %s transferred, the other one sent back at Stripe: no money is asked for (%s, %s)", async (which, state, other) => {
      const rows = [
        { id: "ref_1", amount: 1000, createdAt: 1000 },
        { id: "ref_2", amount: 1000, createdAt: 500_000 },
      ]
      // the first one is the nearer in time to its record
      const failures = [refund({ amount: 1000, createdAt: 1000 }), refund({ id: "re_2", amount: 1000, createdAt: 502_000 })]
      const views: Record<string, StripeRefundView> = { pay_1: stripe({ taken: 10000, refunds: failures }) }
      const w = world({ live: true, payments: [payment({ outstanding: 8000, refunds: rows })], views })
      await round(w)
      const answer = (index: number, how: "transferred" | "at_stripe") => {
        const { refund_id, stripe_id } = w.notes.order_1.find((note) => note.refund_id === rows[index].id) as FailedRefundNote
        w.notes.order_1 = settleNote(w.notes.order_1, { refund_id, stripe_id, covered: false, how, by: "Kati", reason: "r" }, new Date("2026-12-30T10:00:00Z")) as FailedRefundNote[]
      }
      answer(which, "transferred")
      if (other) answer(1 - which, other)
      views.pay_1 = stripe({ taken: 10000, refunded: 1000, refunds: [refund({ id: "re_hand", amount: 1000, createdAt: 900_000, failed: false }), ...failures] })
      w.errors.length = 0
      if (state === "called off") w.order.live = false
      await round(w)
      await round(w)
      // called off, the mark carries money sent by hand, and the shop cannot tell what that covers: one look in Stripe is asked for, no money
      const open = (w.notes.order_1 ?? []).filter((note) => !note.settled)
      expect(open.map((note) => [note.refund_id, note.covered])).toEqual(state === "live" ? [] : [[rows[1 - which].id, true]])
      expect(w.marks.order_1?.captured_unrefunded ?? 0).toBe(0)
      expect(w.errors.filter((line) => /twice|the order is live/.test(line))).toEqual([])
    })

    // barracuda 86386. RED when: of two different failures the nearer in time is named, not the one whose amount is missing: 3000 is asked for
    // instead of 2000 on a live order, and 1000 instead of 2000 once it is called off
    it.each(
      ([true, false] as const).flatMap((live) => ([true, false] as const).flatMap((button) => ([0, 1] as const).flatMap((sent) => ([0, 1] as const).map((nearer) => [live, button, sent, nearer] as const))))
    )("two failures, 1000 and 2000, one sent again at Stripe: the other is asked for, to the forint (live: %s, button: %s, sent: %s, nearer: %s)", async (live, button, sent, nearer) => {
      const rows = [
        { id: "ref_1", amount: 1000, createdAt: 1000 },
        { id: "ref_2", amount: 2000, createdAt: 61_000 },
      ]
      const failures = rows.map((row, i) => refund({ id: `re_${i + 1}`, amount: row.amount, createdAt: row.createdAt + (i === nearer ? 1000 : 3000) }))
      const views: Record<string, StripeRefundView> = { pay_1: stripe({ taken: 10000, refunds: failures }) }
      const w = world({ live: true, payments: [payment({ outstanding: 7000, refunds: rows })], views })
      await round(w)
      expect(w.notes.order_1).toHaveLength(2)
      if (button)
        w.notes.order_1 = settleNote(w.notes.order_1, { refund_id: rows[sent].id, stripe_id: failures[sent].id, covered: false, how: "at_stripe", by: "Kati", reason: "r" }, new Date("2026-12-30T10:00:00Z")) as FailedRefundNote[]
      const amount = rows[sent].amount
      views.pay_1 = stripe({ taken: 10000, refunded: amount, refunds: [refund({ id: "re_hand", amount, createdAt: 900_000, failed: false }), ...failures] })
      w.errors.length = 0
      w.order.live = live
      await round(w)
      await round(w)
      const asked = live ? w.notes.order_1.filter((note) => !note.settled).reduce((all, note) => all + note.amount, 0) : w.marks.order_1.captured_unrefunded
      expect(asked).toBe(rows[1 - sent].amount)
      expect(w.errors.filter((line) => /no failed refund explains/.test(line))).toEqual([])
    })

    // barracuda 86434. RED when: the failed try by hand and the refund it stood for count as two: with nothing new, the amount asked for jumps
    it.each([
      [true, true],
      [true, false],
      [false, true],
      [false, false],
    ])("1000 and 2000 failed, the 1000 went at the second try by hand: 2000 is asked for every day (button: %s, called off at the end: %s)", async (button, calledOff) => {
      const rows = [
        { id: "ref_1", amount: 1000, createdAt: 1000 },
        { id: "ref_2", amount: 2000, createdAt: 61_000 },
      ]
      const failures = rows.map((row, i) => refund({ id: `re_${i + 1}`, amount: row.amount, createdAt: row.createdAt + 1000 }))
      const views: Record<string, StripeRefundView> = { pay_1: stripe({ taken: 10000, refunds: failures }) }
      const w = world({ live: true, payments: [payment({ outstanding: 7000, refunds: rows })], views })
      const asked = () => (w.order.live ? w.notes.order_1.filter((note) => !note.settled).reduce((all, note) => all + note.amount, 0) : w.marks.order_1.captured_unrefunded)
      await round(w)
      expect(asked()).toBe(3000)
      if (button)
        w.notes.order_1 = settleNote(w.notes.order_1, { refund_id: "ref_1", stripe_id: "re_1", covered: false, how: "at_stripe", by: "Kati", reason: "r" }, new Date("2026-12-30T10:00:00Z")) as FailedRefundNote[]
      const byHand = [refund({ id: "re_try", amount: 1000, createdAt: 900_000 }), refund({ id: "re_hand", amount: 1000, createdAt: 1_500_000, failed: false })]
      views.pay_1 = stripe({ taken: 10000, refunded: 1000, refunds: [...byHand, ...failures] })
      w.errors.length = 0
      for (const day of [1, 2, 3, 4]) {
        // nothing happens in between; the last day may be a call-off
        if (day === 4 && calledOff) w.order.live = false
        await round(w)
        expect([day, asked()]).toEqual([day, 2000])
      }
      expect(w.errors.filter((line) => /no failed refund explains/.test(line))).toEqual([])
    })

    it("what is missing adds up from two of three failures: those two, not the nearest one", () => {
      const rows = [1000, 2000, 3000].map((amount, i) => ({ id: `ref_${i + 1}`, amount, createdAt: (i + 1) * 60_000 }))
      const failures = rows.map((row, i) => refund({ id: `re_${i + 1}`, amount: row.amount, createdAt: row.createdAt + (i + 1) * 1000 }))
      const found = (taken: number, refunded: number) => findFailedRefunds(payment({ outstanding: taken - 6000, refunds: rows }), stripe({ taken, refunded, refunds: failures })).failed.map((row) => row.amount)
      expect(found(10000, 1000)).toEqual([2000, 3000])
      // no group adds up: one after the other, as they come
      expect(found(10000, 2500)).toEqual([1000, 2000])
    })

    // RED when: a written pair is guessed again by time: a refund that reached Stripe late takes its neighbour's record, and the money goes twice
    it.each(["at_stripe", "transferred"] as const)("a refund that reached Stripe 59 s late keeps the record its note names (the other one: %s)", async (how) => {
      const rows = [{ id: "ref_1", amount: 1000, createdAt: 0 }]
      const first = refund({ id: "re_1", amount: 1000, createdAt: 59_000 })
      const views: Record<string, StripeRefundView> = { pay_1: stripe({ taken: 10000, refunds: [first] }) }
      const w = world({ live: true, payments: [payment({ outstanding: 9000, refunds: rows })], views })
      await round(w)
      // the second one, a minute later, fails as well
      const second = refund({ id: "re_2", amount: 1000, createdAt: 118_000 })
      Object.assign(w.payments.get("pay_1")!, { outstanding: 8000, refunds: [...rows, { id: "ref_2", amount: 1000, createdAt: 60_000 }] })
      views.pay_1 = stripe({ taken: 10000, refunds: [first, second] })
      await round(w)
      expect(w.notes.order_1.map((note) => [note.refund_id, note.stripe_id]).sort()).toEqual([["ref_1", "re_1"], ["ref_2", "re_2"]])
      w.notes.order_1 = settleNote(w.notes.order_1, { refund_id: "ref_2", stripe_id: "re_2", covered: false, how, by: "Kati", reason: "r" }, new Date("2026-12-30T10:00:00Z")) as FailedRefundNote[]
      w.order.live = false
      if (how === "at_stripe") views.pay_1 = stripe({ taken: 10000, refunded: 1000, refunds: [refund({ id: "re_hand", amount: 1000, createdAt: 900_000, failed: false }), first, second] })
      await round(w)
      expect(w.marks.order_1.captured_unrefunded).toBe(1000)
    })

    // RED when: a failure nobody wrote down yet takes the record a written one names, because it is the nearer in time
    it("a new failure leaves the written pairs their records", () => {
      const rows = [
        { id: "ref_1", amount: 1000, createdAt: 60_000 },
        { id: "ref_2", amount: 1000, createdAt: 0 },
      ]
      const failures = [refund({ id: "re_1", amount: 1000, createdAt: 119_000 }), refund({ id: "re_2", amount: 1000, createdAt: 59_000 })]
      const { failed } = findFailedRefunds(payment({ outstanding: 8000, refunds: rows, told: { re_1: "ref_1" } }), stripe({ taken: 10000, refunds: failures }))
      expect(failed.map((row) => [row.stripeId, row.refundId]).sort()).toEqual([["re_1", "ref_1"], ["re_2", "ref_2"]])
    })

    it("a round cut in half takes up the refund it marked, not its equal twin", async () => {
      const rows = [
        { id: "ref_1", amount: 1000, createdAt: 1000 },
        { id: "ref_2", amount: 1000, createdAt: 500_000 },
      ]
      const failures = [refund({ amount: 1000, createdAt: 1000 }), refund({ id: "re_2", amount: 1000, createdAt: 502_000 })]
      const views = { pay_1: stripe({ taken: 10000, refunded: 1000, refunds: [refund({ id: "re_hand", amount: 1000, createdAt: 900_000, failed: false }), ...failures] }) }
      const w = world({ payments: [payment({ outstanding: 8000, refunds: rows })], views })
      w.marks.order_1 = { captured_unrefunded: 1000, failed_refunds: ["ref_2"], failed_at_stripe: { ref_2: "re_2" } }
      await round(w)
      expect(w.marks.order_1).toMatchObject({ captured_unrefunded: 1000, failed_refunds: ["ref_2"] })
      expect(w.payments.get("pay_1")!.refunds.map((row) => row.id)).toEqual(["ref_1"])
    })

    it("refunded again in the shop, then called off: what is still missing is asked for in full", async () => {
      // 10000 taken; 3000 failed, 3000 went in the shop, the call-off sent 4000: the customer has 7000
      const rows = [
        { id: "ref_1", amount: 3000, createdAt: 1000 },
        { id: "ref_2", amount: 3000, createdAt: 900_000 },
      ]
      const views: Record<string, StripeRefundView> = {
        pay_1: stripe({ taken: 10000, refunded: 3000, refunds: [refund({ amount: 3000 }), refund({ id: "re_2", amount: 3000, createdAt: 900_000, failed: false })] }),
      }
      const w = world({ live: true, payments: [payment({ outstanding: 4000, refunds: rows })], views })
      await round(w)
      say(w, "in_shop")
      w.order.live = false
      const paid = w.payments.get("pay_1")!
      paid.refunds.push({ id: "ref_3", amount: 4000, createdAt: 950_000 })
      paid.outstanding = 0
      views.pay_1 = { ...views.pay_1, refunded: 7000, refunds: [...views.pay_1.refunds, refund({ id: "re_3", amount: 4000, createdAt: 950_000, failed: false })] }
      await round(w)
      expect(w.marks.order_1).toMatchObject({ captured_unrefunded: 3000, failed_refunds: ["ref_1"] })
      expect(w.marks.order_1).not.toHaveProperty("settled_before")
    })

    const own = refund({ payment: "pay_1", record: "ref_1" })
    const hand = refund({ id: "re_hand" })
    const coveredView = () => stripe({ refunded: 33490, refunds: [own, { ...hand, failed: false }] })

    it.each([true, false])("covered up (order live: %s): noted, no amount asked for, once; the covering money fails too: it speaks again", async (live) => {
      const views: Record<string, StripeRefundView> = { pay_1: coveredView() }
      const w = world({ live, payments: [payment({ shared: true })], views })
      const first = await round(w)
      expect(first).toMatchObject({ marked: [], noted: [], covered: [{ orderId: "order_1", amount: 33490 }] })
      expect(w.notes.order_1).toMatchObject([{ refund_id: "ref_1", covered: true }])
      expect(w.marks).toEqual({})
      say(w, "customer_has_it")
      w.errors.length = 0
      const quiet = await round(w)
      expect([failedRefundSummary(quiet), w.errors]).toEqual([null, []])
      expect(w.notes.order_1[0].settled.how).toBe("customer_has_it")

      views.pay_1 = stripe({ refunds: [own, hand] })
      await round(w)
      if (live) {
        expect(w.notes.order_1).toMatchObject([{ covered: false, settled_before: [{ how: "customer_has_it" }] }])
        expect(w.notes.order_1[0]).not.toHaveProperty("settled")
      } else {
        // nothing was sent: all of it is asked for
        expect(w.marks.order_1).toMatchObject({ captured_unrefunded: 33490, noted_before: true })
        expect(w.marks.order_1).not.toHaveProperty("settled_before")
      }
    })

    it("what was sent under the other state is not forgotten at the call-off", async () => {
      const views: Record<string, StripeRefundView> = { pay_1: coveredView() }
      const w = world({ live: true, payments: [payment({ shared: true })], views })
      await round(w)
      say(w, "transferred")
      views.pay_1 = stripe({ refunds: [own, hand] })
      await round(w)
      expect(w.notes.order_1[0]).not.toHaveProperty("settled")
      w.order.live = false
      await round(w)
      expect(w.marks.order_1).toMatchObject({ settled_before: [PART] })
      expect(w.marks.order_1).not.toHaveProperty("captured_unrefunded")
    })

    it("transferred, then surely missing at Stripe: the customer may have it, and a second transfer replaces the first", async () => {
      const views: Record<string, StripeRefundView> = { pay_1: coveredView() }
      const w = world({ live: true, payments: [payment({ shared: true })], views })
      await round(w)
      say(w, "transferred")
      views.pay_1 = stripe({ refunds: [own, hand] })
      await round(w)
      const notes = w.notes.order_1 as FailedRefundNote[]
      const ref = { refund_id: "ref_1", stripe_id: "re_1", covered: false, by: "Kati", reason: "x" }
      const now = new Date("2026-12-30T10:00:00Z")
      const has = settleNote(notes, { ...ref, how: "customer_has_it" }, now) as FailedRefundNote[]
      expect(sentParts(has[0])).toEqual([PART])
      const again = settleNote(notes, { ...ref, how: "transferred" }, now) as FailedRefundNote[]
      expect(sentParts(again[0])).toMatchObject([{ amount: 33490, settled_at: now.toISOString() }])
      // sent at Stripe, and that failed too: nobody has it
      for (const [how, may] of [["in_shop", true], ["at_stripe", false], ["customer_has_it", false]] as const) {
        const before = [{ ...notes[0], settled_before: [{ ...notes[0].settled_before![0], how }] }]
        expect(settleNote(before, { ...ref, how: "customer_has_it" }, now) !== null).toBe(may)
      }
    })

    it("settled, and Stripe shows the money gone back too: the note stays, and it is said once", async () => {
      const views: Record<string, StripeRefundView> = { pay_1: stripe() }
      const w = world({ live: true, views })
      await round(w)
      say(w, "transferred")
      views.pay_1 = stripe({ refunded: 33490, refunds: [refund(), refund({ id: "re_2", failed: false })] })
      w.errors.length = 0
      await round(w)
      expect(w.errors.join()).toContain("the customer has it twice")
      w.errors.length = 0
      await round(w)
      expect(w.errors).toEqual([])
      expect(w.notes.order_1).toHaveLength(1)
    })

    it("a note from before gets its state; where nothing explains the difference, the state is 'not known'", async () => {
      for (const [view, covered] of [
        [stripe(), false],
        [stripe({ refunded: 10000, refunds: [refund(), refund({ id: "re_2", amount: 10000, failed: false })] }), true],
      ] as const) {
        const w = world({ live: true, views: { pay_1: view } })
        w.notes.order_1 = [{ refund_id: "ref_1", stripe_id: "re_1", payment_id: "pay_1", amount: 33490, shared: false, at: "x" }]
        const report = await round(w)
        expect(w.notes.order_1).toMatchObject([{ at: "x", covered }])
        expect(report.noted).toEqual([])
        w.steps.length = 0
        await round(w)
        expect(w.steps).toEqual(["lock order_1", "unlock"])
      }
    })

    it("only as the page showed it, once, and can be taken back", async () => {
      const w = world({ live: true })
      await round(w)
      const notes = w.notes.order_1 as FailedRefundNote[]
      const ref = { refund_id: "ref_1", stripe_id: "re_1", covered: false }
      const input = { ...ref, how: "transferred", by: "Kati", reason: "utalva" } as const
      const now = new Date("2026-12-30T10:00:00Z")
      for (const wrong of [{ refund_id: "ref_2" }, { stripe_id: "re_2" }, { covered: true }, { how: "customer_has_it" as const }])
        expect(settleNote(notes, { ...input, ...wrong }, now)).toBeNull()
      // a shared payment: from money sent at Stripe the shop cannot tell which order it was for
      const atStripe = { ...input, how: "at_stripe" as const }
      expect(settleNote(notes, atStripe, now)).toMatchObject([{ settled: { how: "at_stripe" } }])
      expect(settleNote([{ ...notes[0], shared: true }], atStripe, now)).toBeNull()
      expect(reopenNote(notes, ref)).toBe("already")
      const settled = settleNote(notes, input, now) as FailedRefundNote[]
      expect(settled[0].settled).toEqual({ how: "transferred", amount: 33490, at: now.toISOString(), by: "Kati", reason: "utalva" })
      expect(settleNote(settled, { ...input, by: "Anna" }, now)).toBe("already")
      expect(reopenNote(settled, { ...ref, covered: true })).toBeNull()
      expect(reopenNote(settled, ref)).toEqual(notes)
      // a note no round of this version has seen has no state yet: it cannot be settled
      const { covered: _covered, ...old } = notes[0]
      expect(settleNote([old], input, now)).toBeNull()
    })
  })
})
