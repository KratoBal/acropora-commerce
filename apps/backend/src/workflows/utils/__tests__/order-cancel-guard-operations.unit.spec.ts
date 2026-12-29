const run = jest.fn()
jest.mock("@medusajs/medusa/core-flows", () => ({ refundPaymentWorkflow: () => ({ run }) }))

import { moneyAfterCancelOperations, orderCancelOperations } from "../order-cancel-guard-operations"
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
})

/*
  WHAT TURNS THIS RED: a held or a released card read as charged (the shop would book and refund money nobody took); the other order's
  money of a mixed cart counted; Stripe's fillér taken for forint; Stripe not answering read as "nothing taken"; the booking of a charge
  Stripe already made sent to Stripe again.
*/
const SHARED = { id: "pi_1", stripe_share: { transactionId: "pi_1", total: 21950, own: 17000 } }
describe("a hold that could not be released", () => {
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
  const charged = (body: unknown, data: Record<string, unknown> = { id: "pi_1" }, status = 200) => {
    global.fetch = jest.fn(async () => new Response(JSON.stringify(body), { status })) as never
    const payment = { id: "pay_1", outstanding: 0, captured: 0, canceled: false, data }
    return moneyAfterCancelOperations({} as never, "user_1").chargedAtStripe(payment)
  }

  it("says what Stripe took for this payment", async () => {
    expect(await charged({ status: "succeeded", amount_received: 3349000, currency: "huf" })).toBe(33490)
    expect(await charged({ status: "requires_capture", amount_received: 0, currency: "huf" })).toBe(0)
    expect(await charged({ status: "canceled", amount_received: 0, currency: "huf" })).toBe(0)
    await expect(charged({ error: {} }, undefined, 500)).rejects.toThrow("Stripe answered 500")
  })

  it("of a mixed cart's payment, only this order's part", async () => {
    const intent = { status: "succeeded", amount_received: 2195000, currency: "huf", metadata: { "a:pay_1": "1700000", "a:pay_2": "495000" } }
    expect(await charged(intent, SHARED)).toBe(17000)
    expect(await charged({ ...intent, metadata: { "a:pay_2": "495000" } }, SHARED)).toBe(0)
    // the parts are written on the intent BEFORE the capture, so they are there on a card that is only held
    expect(await charged({ ...intent, status: "requires_capture", amount_received: 0 }, SHARED)).toBe(0)
  })

  it("back at Stripe means the whole charge, not a hold's released rest", async () => {
    const back = (charge: unknown) => {
      global.fetch = jest.fn(async () => new Response(JSON.stringify({ status: "succeeded", latest_charge: charge }), { status: 200 })) as never
      const payment = { id: "pay_1", outstanding: 1, captured: 1, canceled: false, data: { id: "pi_1" } }
      return moneyAfterCancelOperations({} as never, "user_1").backAtStripe(payment)
    }
    expect(await back({ refunded: true, amount_refunded: 100 })).toBe(true)
    expect(String((global.fetch as jest.Mock).mock.calls[0][0])).toContain("expand[]=latest_charge")
    expect(await back({ refunded: false, amount_refunded: 60 })).toBe(false)
    expect(await back("ch_1")).toBe(false)
  })

  it("the charge is booked as already made", async () => {
    const capturePayment = jest.fn()
    await moneyAfterCancelOperations({ resolve: () => ({ capturePayment }) } as never, "user_1").bookCharge("pay_1", 33490)
    expect(capturePayment).toHaveBeenCalledWith({ payment_id: "pay_1", amount: 33490, captured_by: "user_1", is_captured: true })
  })
})
