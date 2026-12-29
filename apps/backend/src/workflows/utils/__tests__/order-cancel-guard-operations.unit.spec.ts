import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"

const run = jest.fn()
jest.mock("@medusajs/medusa/core-flows", () => ({ refundPaymentWorkflow: () => ({ run }) }))

import { moneyAfterCancelOperations, orderCancelOperations } from "../order-cancel-guard-operations"
import { STRIPE_PROVIDER_API_VERSION } from "../stripe-config"
import { CANCEL_REFUND_NOTE, CANCEL_REFUNDS_NOTED_KEY } from "../order-cancel-guard"

/*
  WHAT TURNS THIS RED (card 422d87e9): a refund booked by the cancellation without its note. On a bank transfer it then reads as
  money a person never sent back, or hides what they did send before.
*/
it("the cancellation's own refund carries its note", async () => {
  await orderCancelOperations({} as never, "user_1").refund("pay_1", 3500)
  expect(run).toHaveBeenCalledWith({ input: { payment_id: "pay_1", amount: 3500, created_by: "user_1", note: CANCEL_REFUND_NOTE } })
})

it("the mark is written on the order alone, beside its other metadata", async () => {
  const updateOrders = jest.fn()
  await orderCancelOperations({ resolve: () => ({ updateOrders }) } as never, "user_1").markSentBackBefore("order_1")
  expect(updateOrders).toHaveBeenCalledWith([{ id: "order_1", metadata: { [CANCEL_REFUNDS_NOTED_KEY]: true } }])
})

/*
  Card ebd2383d. WHAT TURNS THIS RED: the money left after a cancel written under another key than the one the OS and the hand refund read,
  or without its amount; a mark a person may have settled already written over.
*/
it("the money left is written with the mark the OS reads, and a mark that is there stays", async () => {
  const write = async (metadata: Record<string, unknown> | null) => {
    const updateOrders = jest.fn()
    const container = { resolve: (key: string) => (key === "query" ? { graph: async () => ({ data: [{ id: "order_1", metadata }] }) } : { updateOrders }) }
    await moneyAfterCancelOperations(container as never, "user_1").markMoneyLeft("order_1", 33490)
    return updateOrders.mock.calls
  }
  expect(await write(null)).toEqual([
    [[{ id: "order_1", metadata: { unsuccessful_close_credits_given_back: { credit_lines: 0, captured_unrefunded: 33490, at: expect.any(String) } } }]],
  ])
  // the close of a shipped order left a mark with nothing to pay back; now there is
  expect(await write({ unsuccessful_close_credits_given_back: { credit_lines: 2, captured_unrefunded: 0, at: "2026-12-28T10:00:00Z" } })).toEqual([
    [[{ id: "order_1", metadata: { unsuccessful_close_credits_given_back: { credit_lines: 2, captured_unrefunded: 33490, at: expect.any(String) } } }]],
  ])
  expect(await write({ unsuccessful_close_credits_given_back: { captured_unrefunded: 33490, settled_at: "2026-12-29T10:00:00Z" } })).toEqual([])
  // what a person sent back before the mark was opened again is not asked for (card 909d3764)
  const before = [{ amount: 30000, settled_at: "2026-12-29T10:00:00Z" }]
  expect(await write({ unsuccessful_close_credits_given_back: { captured_unrefunded: 0, settled_before: before } })).toEqual([
    [[{ id: "order_1", metadata: { unsuccessful_close_credits_given_back: { credit_lines: 0, captured_unrefunded: 3490, at: expect.any(String), settled_before: before } } }]],
  ])
  expect(await write({ unsuccessful_close_credits_given_back: { captured_unrefunded: 0, settled_before: [{ ...before[0], amount: 33490 }] } })).toEqual([])
})

/*
  WHAT TURNS THIS RED: a held or a released card read as charged (the shop would book and refund money nobody took); a hold's released rest
  read as money paid back; the other order's money of a mixed cart counted as taken for this one; Stripe's fillér taken for forint; Stripe
  not answering read as "nothing taken"; the booking of a charge Stripe already made sent to Stripe again.
*/
const SHARED = { id: "pi_1", stripe_share: { transactionId: "pi_1", total: 21950, own: 17000 } }
describe("what Stripe has of a payment", () => {
  const key = process.env.STRIPE_API_KEY
  const realFetch = global.fetch
  beforeEach(() => {
    process.env.STRIPE_API_KEY = "teszt"
  })
  afterEach(() => {
    if (key === undefined) delete process.env.STRIPE_API_KEY
    else process.env.STRIPE_API_KEY = key
    global.fetch = realFetch
  })
  const asked = (body: Record<string, unknown>, data: Record<string, unknown> = { id: "pi_1" }, status = 200) => {
    global.fetch = jest.fn(async () => new Response(JSON.stringify({ currency: "huf", ...body }), { status })) as never
    return orderCancelOperations({} as never, "user_1").atStripe({ id: "pay_1", outstanding: 0, captured: 0, canceled: false, data })
  }
  const taken = (amount_received: number, charge: { amount: number; amount_refunded: number }) => ({
    status: "succeeded",
    amount_received,
    latest_charge: charge,
  })

  it("a taken payment: all of it here, a part of it, or none", async () => {
    const all = 3349000
    expect(await asked(taken(all, { amount: all, amount_refunded: 0 }))).toEqual({ charged: 33490, left: 33490 })
    expect(await asked(taken(all, { amount: all, amount_refunded: 1349000 }))).toEqual({ charged: 33490, left: 20000 })
    expect(await asked(taken(all, { amount: all, amount_refunded: all }))).toEqual({ charged: 33490, left: 0 })
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0]
    expect(String(url)).toContain("expand[]=latest_charge")
    // in the version the provider that made the payment uses, not the account's own
    expect(init.headers["stripe-version"]).toBe(STRIPE_PROVIDER_API_VERSION)
  })

  // stage #36: a capture smaller than the hold releases the rest as a refund object
  it("a hold's released rest is not money paid back", async () => {
    expect(await asked(taken(1200000, { amount: 1600000, amount_refunded: 400000 }))).toEqual({ charged: 12000, left: 12000 })
    expect(await asked(taken(1200000, { amount: 1600000, amount_refunded: 1600000 }))).toEqual({ charged: 12000, left: 0 })
  })

  it("a held or a released card: nothing taken", async () => {
    for (const status of ["requires_capture", "canceled"])
      expect(await asked({ status, amount_received: 0, latest_charge: { amount: 100, amount_refunded: 0 } })).toEqual({ charged: 0, left: 0 })
  })

  it("no answer, no amount or no key is not 'nothing taken'", async () => {
    await expect(asked({ error: {} }, undefined, 500)).rejects.toThrow("Stripe answered 500")
    await expect(asked({ status: "succeeded", amount_received: 100, latest_charge: "ch_1" })).rejects.toThrow("no amount")
    delete process.env.STRIPE_API_KEY
    await expect(asked({ status: "succeeded" })).rejects.toThrow("no Stripe key")
  })

  it("of a mixed cart's payment, only this order's part", async () => {
    const intent = { ...taken(2195000, { amount: 2195000, amount_refunded: 0 }), metadata: { "a:pay_1": "1700000", "a:pay_2": "495000" } }
    expect(await asked(intent, SHARED)).toEqual({ charged: 17000, left: 17000 })
    expect(await asked({ ...intent, metadata: { "a:pay_2": "495000" } }, SHARED)).toEqual({ charged: 0, left: 0 })
    // the parts are written on the intent BEFORE the capture, so they are there on a card that is only held
    expect(await asked({ ...intent, status: "requires_capture", amount_received: 0 }, SHARED)).toEqual({ charged: 0, left: 0 })
  })

  it("whether a person settled the refund by hand is read from the mark", async () => {
    const settled = async (mark: unknown) => {
      const graph = async () => ({ data: [{ id: "order_1", status: "pending", metadata: { unsuccessful_close_credits_given_back: mark } }] })
      return (await orderCancelOperations({ resolve: () => ({ graph }) } as never, "user_1").load("order_1"))?.settledByHand
    }
    expect(await settled({ captured_unrefunded: 1, settled_at: "2026-12-29T10:00:00Z" })).toBe(true)
    expect(await settled({ captured_unrefunded: 1 })).toBe(false)
    // opened again since, by a refund that failed: still sent back once (card 909d3764)
    expect(await settled({ captured_unrefunded: 1, settled_before: [{ amount: 1, settled_at: "2026-12-29T10:00:00Z" }] })).toBe(true)
    expect(await settled(undefined)).toBe(false)
  })

  it("the charge is booked as already made", async () => {
    const capturePayment = jest.fn()
    await orderCancelOperations({ resolve: () => ({ capturePayment }) } as never, "user_1").bookCharge("pay_1", 33490)
    expect(capturePayment).toHaveBeenCalledWith({ payment_id: "pay_1", amount: 33490, captured_by: "user_1", is_captured: true })
  })
})

it("the version is the installed provider's own", () => {
  const base = readFileSync(join(dirname(require.resolve("@medusajs/payment-stripe", { paths: [require.resolve("@medusajs/medusa")] })), "core/stripe-base.js"), "utf8")
  expect(base).toContain(`DEFAULT_STRIPE_API_VERSION = "${STRIPE_PROVIDER_API_VERSION}"`)
})
