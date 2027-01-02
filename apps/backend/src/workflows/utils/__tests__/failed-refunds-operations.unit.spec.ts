import { ORDER_BUSINESS_STATUS_MODULE } from "../../../modules/order-business-status"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { GIVEN_BACK_METADATA_KEY } from "../cancel-on-unsuccessful-close"
import { findFailedRefunds } from "../failed-refunds"
import { changeFailedRefundNote, failedRefundOperations, stripeRefundView } from "../failed-refunds-operations"
import { STRIPE_PROVIDER_API_VERSION } from "../stripe-config"

/*
  The Medusa side. The writes themselves were measured on the real modules and a real Postgres (2026-12-29, the PR); here: Stripe's answer
  read right, what is asked, and the ORDER of the writes. WHAT TURNS IT RED: half a refund list trusted, a missing amount read as zero, a
  mixed cart's whole intent taken for one order's, the refund record gone before the rest.
*/

/** #1051 as Stripe answered on 2026-12-29 (`latest_charge.refunds`, version 2024-04-10). */
const FAILED_1051 = {
  status: "succeeded",
  amount_received: 3349000,
  currency: "huf",
  metadata: {},
  latest_charge: {
    amount: 3349000,
    amount_captured: 3349000,
    amount_refunded: 0,
    refunds: {
      has_more: false,
      data: [{ id: "re_a", amount: 3349000, status: "failed", created: 1798535774, metadata: {} }],
    },
  },
}
/** A capture smaller than its hold, the same day: the released rest is a refund object. */
const RELEASED = {
  status: "succeeded",
  amount_received: 60000,
  currency: "huf",
  metadata: {},
  latest_charge: {
    amount: 100000,
    amount_captured: 60000,
    amount_refunded: 40000,
    refunds: { has_more: false, data: [{ id: "re_b", amount: 40000, status: "succeeded", created: 1798537150, metadata: {} }] },
  },
}

describe("Stripe's answer", () => {
  it("#1051: the refund is failed and its money is here", () => {
    const view = stripeRefundView(FAILED_1051, "pay_1", false)
    expect(view).toEqual({
      taken: 33490,
      released: 0,
      refunded: 0,
      refunds: [{ id: "re_a", amount: 33490, failed: true, pending: false, createdAt: 1798535774000, payment: null, record: null }],
    })
  })

  it("the released part of a hold is told apart from a refund", () => {
    const view = stripeRefundView(RELEASED, "pay_1", false)
    expect(view).toMatchObject({ taken: 600, released: 400, refunded: 400 })
    const payment = { id: "pay_1", orderId: "o", intentId: "pi", shared: false, outstanding: 600, refunds: [], noted: [], handSettled: 0 }
    expect(findFailedRefunds(payment, view)).toMatchObject({ failed: [], unexplained: 0 })
  })

  it("a canceled refund did not go either", () => {
    const body = structuredClone(FAILED_1051)
    body.latest_charge.refunds.data[0].status = "canceled"
    expect(stripeRefundView(body, "pay_1", false).refunds[0].failed).toBe(true)
  })

  // RED when: a waiting refund is read as one that went; Stripe's word for the reason is lost, or made up
  it("a refund that waits is told apart from one that went or failed, with the reason if there is one", () => {
    const facts = (over: object) => {
      const body = structuredClone(FAILED_1051)
      Object.assign(body.latest_charge.refunds.data[0], over)
      return stripeRefundView(body, "pay_1", false).refunds[0]
    }
    expect(facts({ status: "pending", pending_reason: "insufficient_funds" })).toMatchObject({ failed: false, pending: true, reason: "insufficient_funds" })
    expect(facts({ status: "requires_action" })).toMatchObject({ failed: false, pending: true })
    expect(facts({ status: "pending" })).not.toHaveProperty("reason")
    expect(facts({ status: "succeeded" })).toMatchObject({ failed: false, pending: false })
    expect(facts({})).toMatchObject({ failed: true, pending: false })
  })

  it("on a mixed cart's intent: this payment's own part, and the names on the refund", () => {
    const body: any = structuredClone(FAILED_1051)
    body.metadata = { "a:pay_1": "100000", "a:pay_2": "3249000" }
    body.latest_charge.refunds.data[0].metadata = { acropora_payment: "pay_1", acropora_refund: "ref_1" }
    expect(stripeRefundView(body, "pay_1", true)).toMatchObject({ taken: 1000, refunds: [{ payment: "pay_1", record: "ref_1" }] })
  })

  it("refuses half a list, no list, and a missing amount", () => {
    const more = structuredClone(FAILED_1051)
    more.latest_charge.refunds.has_more = true
    expect(() => stripeRefundView(more, "pay_1", false)).toThrow("refund list")
    expect(() => stripeRefundView({ ...FAILED_1051, latest_charge: null }, "pay_1", false)).toThrow("refund list")
    const none: any = structuredClone(FAILED_1051)
    delete none.latest_charge.amount_refunded
    expect(() => stripeRefundView(none, "pay_1", false)).toThrow("no amount")
  })
})

describe("the shop's side", () => {
  const steps: any[] = []
  const NOTE = { refund_id: "ref_1", stripe_id: "re_1", payment_id: "pay_1", amount: 3000, shared: false, at: "2026-12-29T03:50:00.000Z" }
  const WAITS = { stripe_id: "re_w", refund_id: null, payment_id: "pay_1", amount: 100, shared: false, since: "2026-12-28T10:00:00.000Z" }
  const rows: Record<string, any[]> = {
    refund: [{ id: "ref_1", payment_id: "pay_1" }, { id: "ref_2", payment_id: "pay_1" }],
    payment: [
      {
        id: "pay_1",
        payment_collection_id: "col_1",
        data: { id: "pi_1" },
        captures: [{ amount: 5000 }],
        refunds: [
          { id: "ref_1", amount: 3000, created_at: "2026-12-29T10:00:00Z" },
          { id: "ref_2", amount: 500, created_at: "2026-12-29T11:00:00Z" },
        ],
      },
    ],
    payment_collection: [{ id: "col_1", order: { id: "order_1", metadata: { card_refunds_sent_back: [NOTE], card_refunds_pending: [WAITS, { ...WAITS, stripe_id: "re_else", payment_id: "pay_2" }], [GIVEN_BACK_METADATA_KEY]: { captured_unrefunded: 700, settled_at: "t", failed_at_stripe: { ref_gone: "re_gone", ref_2: "re_half" } } } }, payments: [{ refunds: [{ id: "ref_1", amount: 3000 }, { id: "ref_2", amount: 500 }] }] }],
    order: [
      {
        id: "order_1",
        status: "pending",
        metadata: { other: "stays", card_refunds_sent_back: [NOTE], card_refunds_pending: [WAITS], [GIVEN_BACK_METADATA_KEY]: { captured_unrefunded: 1 } },
        payment_collections: [
          { payments: [{ captures: [{ amount: 5000 }], refunds: [{ id: "ref_1", amount: 3000 }] }] },
          { payments: [{ captures: [{ amount: 200 }], refunds: [] }] },
        ],
      },
    ],
  }
  const asked: any[] = []
  let business: string | null = "stocking"
  const container: any = {
    resolve: (key: string) =>
      ({
        [ContainerRegistrationKeys.PG_CONNECTION]: {
          raw: async (sql: string, bindings: unknown[]) => {
            asked.push({ sql, bindings })
            const old = { card_refunds_sent_back: [{ ...NOTE, payment_id: "pay_9" }], card_refunds_pending: [{ ...WAITS, payment_id: "pay_8" }] }
            const key = bindings[0] as keyof typeof old
            return { rows: [{ id: "order_9", display_id: "7", metadata: { [key]: old[key] } }] }
          },
        },
        [ORDER_BUSINESS_STATUS_MODULE]: { listOrderBusinessStatusModels: async () => (business ? [{ status: business }] : []) },
        [ContainerRegistrationKeys.QUERY]: {
          graph: async (query: any) => {
            asked.push(query)
            return { data: rows[query.entity] }
          },
        },
        [ContainerRegistrationKeys.LOGGER]: { error: () => undefined },
        [Modules.ORDER]: {
          listOrderTransactions: async (filter: any) => (steps.push(["list", filter]), [{ id: "trx_1" }]),
          softDeleteOrderTransactions: async (ids: any) => void steps.push(["transaction", ids]),
          updateOrders: async (data: any) => void steps.push(["order", data]),
        },
        [Modules.PAYMENT]: {
          updatePaymentCollections: async (id: any, data: any) => void steps.push(["collection", id, data]),
          updateRefunds: async (data: any) => void steps.push(["refund", data]),
          softDeleteRefunds: async (ids: any) => void steps.push(["refund gone", ids]),
        },
      })[key],
  }
  const PAYMENT = { id: "pay_1", orderId: "order_1", intentId: "pi_1", shared: false, outstanding: 1500, refunds: [], noted: [], handSettled: 0 }
  const FAILED = { refundId: "ref_1", stripeId: "re_1", amount: 3000 }

  beforeEach(() => {
    steps.length = 0
    asked.length = 0
  })

  it("a payment with two refunds is one payment, card payments only, with its order and what is outstanding", async () => {
    const since = new Date("2026-11-24T00:00:00Z")
    const found = await failedRefundOperations(container).refundedSince(since)
    expect(found).toEqual([
      {
        id: "pay_1",
        orderId: "order_1",
        intentId: "pi_1",
        shared: false,
        outstanding: 1500,
        refunds: [
          { id: "ref_1", amount: 3000, createdAt: Date.parse("2026-12-29T10:00:00Z") },
          { id: "ref_2", amount: 500, createdAt: Date.parse("2026-12-29T11:00:00Z") },
        ],
        noted: ["ref_1"],
        waiting: ["re_w"],
        writtenOff: ["re_gone"],
        first: ["re_gone", "re_half"],
        told: { re_1: "ref_1", re_gone: "ref_gone", re_half: "ref_2" },
        handSettled: 700,
      },
    ])
    expect(asked[0].filters).toEqual({ created_at: { $gte: since } })
    // the noted failure and the waiting refund of another order too, however old its refund is
    expect(asked[3].filters).toEqual({ id: ["pay_1", "pay_9", "pay_8"], provider_id: "pp_stripe_stripe" })
  })

  it("reads the order as it stands: all of its money, its mark and notes, and whether it was called off", async () => {
    const read = () => failedRefundOperations(container).loadOrder("order_1")
    expect(await read()).toEqual({
      calledOff: false,
      captured: 5200,
      refunds: [{ id: "ref_1", amount: 3000 }],
      mark: { captured_unrefunded: 1 },
      notes: [NOTE],
      pending: [WAITS],
    })
    business = "closed_unsuccessfully"
    expect((await read())!.calledOff).toBe(true)
    business = null
    rows.order[0].status = "canceled"
    expect((await read())!.calledOff).toBe(true)
    rows.order[0].status = "pending"
  })

  it("writes only the keys it is given", async () => {
    const { writeOrder } = failedRefundOperations(container)
    await writeOrder("order_1", { mark: { captured_unrefunded: 3000 } })
    await writeOrder("order_1", { notes: [] })
    await writeOrder("order_1", { pending: [] })
    expect(steps).toEqual([
      ["order", [{ id: "order_1", metadata: { [GIVEN_BACK_METADATA_KEY]: { captured_unrefunded: 3000 } } }]],
      ["order", [{ id: "order_1", metadata: { card_refunds_sent_back: [] } }]],
      ["order", [{ id: "order_1", metadata: { card_refunds_pending: [] } }]],
    ])
  })

  it("writes the refund off, its record last: while it counts, the next round finds it", async () => {
    await failedRefundOperations(container).writeOff(PAYMENT, FAILED)
    expect(steps).toEqual([
      ["list", { reference: "refund", reference_id: "ref_1" }],
      ["transaction", ["trx_1"]],
      ["collection", "col_1", { refunded_amount: 500 }],
      ["refund", { id: "ref_1", status: "failed" }],
      ["refund gone", ["ref_1"]],
    ])
  })

  // RED when: the settlement is written outside the payment lock, or on a note read before it; the answer is "done" with nothing written
  it("a person's settlement goes on the note read inside the payment lock", async () => {
    const order = rows.order[0]
    const before = order.metadata.card_refunds_sent_back
    const locked: string[] = []
    const inside: any = {
      resolve: (key: string) =>
        key === Modules.LOCKING
          ? {
              execute: async (name: string, job: () => Promise<unknown>) => {
                locked.push(name)
                // the round gave the note its state while this one waited
                order.metadata.card_refunds_sent_back = [{ ...NOTE, covered: false }]
                return job()
              },
            }
          : container.resolve(key),
    }
    const settle = { refund_id: "ref_1", stripe_id: "re_1", covered: false, how: "transferred", by: "Kati", reason: "utalva" } as const
    const now = new Date("2026-12-30T10:00:00Z")
    const settled = { ...NOTE, covered: false, settled: { how: "transferred", amount: 3000, at: now.toISOString(), by: "Kati", reason: "utalva" } }
    try {
      expect(await changeFailedRefundNote(inside, "order_1", { settle }, now)).toEqual({ status: "done", notes: [settled] })
      expect(locked).toEqual(["order-payment:order_1"])
      expect(steps).toEqual([["order", [{ id: "order_1", metadata: { card_refunds_sent_back: [settled] } }]]])
      steps.length = 0
      expect((await changeFailedRefundNote(inside, "order_1", { settle: { ...settle, covered: true } }, now)).status).toBe("changed")
      expect((await changeFailedRefundNote(inside, "order_1", { reopen: { refund_id: "ref_1", stripe_id: "re_1", covered: false } }, now)).status).toBe("already")
      const kept = rows.order
      rows.order = []
      expect(await changeFailedRefundNote(inside, "order_1", { settle }, now)).toEqual({ status: "not_found", notes: [] })
      rows.order = kept
      expect(steps).toEqual([])
    } finally {
      order.metadata.card_refunds_sent_back = before
    }
  })

  describe("the question", () => {
    const before = process.env.STRIPE_API_KEY
    const realFetch = global.fetch
    afterEach(() => {
      global.fetch = realFetch
      if (before === undefined) delete process.env.STRIPE_API_KEY
      else process.env.STRIPE_API_KEY = before
    })

    it("one read, with the refunds, in the provider's API version", async () => {
      process.env.STRIPE_API_KEY = "test"
      const calls: any[] = []
      global.fetch = (async (url: any, init: any) => (calls.push([url, init]), new Response(JSON.stringify(FAILED_1051)))) as any
      expect(await failedRefundOperations(container).atStripe(PAYMENT)).toMatchObject({ taken: 33490, refunded: 0 })
      expect(calls).toHaveLength(1)
      expect(calls[0][1].method).toBe("GET")
      expect(decodeURIComponent(calls[0][0])).toBe("https://api.stripe.com/v1/payment_intents/pi_1?expand[]=latest_charge.refunds")
      expect(calls[0][1].headers["stripe-version"]).toBe(STRIPE_PROVIDER_API_VERSION)
    })

    it("an error answer, or no key, is not an answer", async () => {
      process.env.STRIPE_API_KEY = "test"
      global.fetch = (async () => new Response(JSON.stringify(FAILED_1051), { status: 500 })) as any
      await expect(failedRefundOperations(container).atStripe(PAYMENT)).rejects.toThrow("500")
      delete process.env.STRIPE_API_KEY
      await expect(failedRefundOperations(container).atStripe(PAYMENT)).rejects.toThrow("key")
    })
  })
})
