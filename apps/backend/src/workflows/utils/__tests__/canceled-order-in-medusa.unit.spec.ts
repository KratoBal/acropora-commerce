import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { updateOrderWorkflow } from "@medusajs/medusa/core-flows"
import { asValue, createContainer } from "awilix"

import { GIFT_CARD_MODULE } from "../../../modules/gift-card"
import { prepareOrderCancel } from "../order-cancel-guard"
import { orderCancelOperations } from "../order-cancel-guard-operations"
import { settleManualRefund } from "../manual-refund-settle"

/*
  MEDUSA'S OWN WORKFLOWS, NOT STAND-INS FOR THEM (card ebd2383d; barracuda 85448: the first version refunded AFTER the cancel, its tests
  were green because the refund in them was a stand-in, and the real one never reaches the payment provider on a canceled order).

  WHAT TURNS THIS RED: the lost charge's refund asked for where Medusa refuses it; the "Rendezve" button writing through a workflow that
  refuses a canceled order. The two controls say why both are done as they are; if one of them passes one day, Medusa has changed.
*/
const AMOUNT = 33490
const world = (order: { status: string; metadata?: Record<string, unknown> }, booked = 0) => {
  const calls: string[] = []
  const payment = { captured: booked }
  const raw = (value: number) => ({ value: String(value) })
  const paymentRow = () => ({
    id: "pay_1",
    provider_id: "pp_stripe_stripe",
    payment_collection_id: "pay_col_1",
    currency_code: "huf",
    amount: AMOUNT,
    raw_amount: raw(AMOUNT),
    data: { id: "pi_1" },
    canceled_at: null,
    captures: payment.captured ? [{ amount: payment.captured, raw_amount: raw(payment.captured) }] : [],
    refunds: [],
  })
  const orderRow = () => ({
    id: "order_1",
    total: AMOUNT,
    currency_code: "huf",
    region_id: "reg_1",
    fulfillments: [],
    // the order owes nothing back yet, so Medusa's refund writes its credit line first, and THAT refuses a canceled order
    summary: { pending_difference: 0, raw_pending_difference: raw(0) },
    metadata: {},
    ...order,
    payment_collections: [{ id: "pay_col_1", payments: [paymentRow()] }],
  })
  const remoteQuery = async (query: { __value?: unknown }) => {
    const asked = JSON.stringify(query?.__value ?? query)
    if (asked.includes("order_payment_collection")) return [{ order: { id: "order_1" } }]
    return asked.includes("captures") ? [paymentRow()] : [orderRow()]
  }
  const updateOrders = jest.fn()
  // the order module's change bookkeeping: whatever it is asked, it takes it
  const orderModule = new Proxy({ updateOrders } as Record<string, unknown>, {
    get: (target, name) => (name === "then" ? undefined : (target[String(name)] ?? (async (input: unknown) => (String(name).startsWith("list") ? [] : input)))),
  })
  const container = createContainer()
  container.register({
    [ContainerRegistrationKeys.LOGGER]: asValue({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
    [ContainerRegistrationKeys.REMOTE_QUERY]: asValue(remoteQuery),
    [ContainerRegistrationKeys.QUERY]: asValue({
      graph: async ({ entity }: { entity: string }) => ({
        data: entity === "order_change" ? [{ id: "ordch_1", status: "pending", actions: [] }] : [orderRow()],
      }),
    }),
    [Modules.LOCKING]: asValue({
      acquire: async () => undefined,
      release: async () => true,
      execute: async (_key: string, job: () => Promise<unknown>) => job(),
    }),
    [Modules.PAYMENT]: asValue({
      capturePayment: async (input: { amount: number; is_captured?: boolean }) => {
        calls.push(`book ${input.amount} ${input.is_captured}`)
        payment.captured = input.amount
      },
      refundPayment: async (input: { amount: number }) => {
        calls.push(`provider refund ${input.amount}`)
        return { ...paymentRow(), refunds: [{ id: "ref_1", amount: input.amount, raw_amount: raw(input.amount) }] }
      },
    }),
    [Modules.ORDER]: asValue(orderModule),
    [Modules.EVENT_BUS]: asValue({ emit: async () => undefined, releaseGroupedEvents: async () => undefined, clearGroupedEvents: async () => undefined }),
    [GIFT_CARD_MODULE]: asValue({ recallPurchasedGiftCard: async () => ({ action: "none" }) }),
  })
  return { container: container as never, calls, updateOrders }
}
const messageOf = (attempt: Promise<unknown>) =>
  attempt.then(
    () => "passed",
    (error: { message?: string }) => String(error?.message ?? error)
  )

const saved = { key: process.env.STRIPE_API_KEY, fetch: global.fetch }
beforeEach(() => {
  process.env.STRIPE_API_KEY = "teszt"
  const intent = {
    status: "succeeded",
    currency: "huf",
    amount_received: AMOUNT * 100,
    latest_charge: { amount: AMOUNT * 100, amount_refunded: 0 },
  }
  global.fetch = jest.fn(async () => new Response(JSON.stringify(intent), { status: 200 })) as never
})
afterEach(() => {
  if (saved.key === undefined) delete process.env.STRIPE_API_KEY
  else process.env.STRIPE_API_KEY = saved.key
  global.fetch = saved.fetch
})

describe("the money goes back before the cancel, through Medusa's own refund", () => {
  it("a charge whose answer was lost is booked, and the refund reaches the payment provider", async () => {
    const { container, calls } = world({ status: "pending" })
    const answer = await prepareOrderCancel("order_1", orderCancelOperations(container, "user_1"))
    expect(calls).toEqual([`book ${AMOUNT} true`, `provider refund ${AMOUNT}`])
    expect(answer).toEqual({ action: "pass", refunded: [{ paymentId: "pay_1", amount: AMOUNT }] })
  })

  it("the control: on a canceled order the same refund stops before the provider", async () => {
    const { container, calls } = world({ status: "canceled" }, AMOUNT)
    expect(await messageOf(orderCancelOperations(container, "user_1").refund("pay_1", AMOUNT))).toMatch(/has been canceled/)
    expect(calls).toEqual([])
  })
})

describe("the 'Rendezve' button on a canceled order", () => {
  const mark = { credit_lines: 0, captured_unrefunded: AMOUNT, at: "2026-12-29T09:00:00.000Z" }
  const canceled = { status: "canceled", metadata: { unsuccessful_close_credits_given_back: mark } }

  it("is written", async () => {
    const { container, updateOrders } = world(canceled, AMOUNT)
    expect(await settleManualRefund(container, "order_1", { settled_by: "Kiss Anna" }, "user_1")).toMatchObject({ status: "settled" })
    expect(updateOrders).toHaveBeenCalledWith([
      { id: "order_1", metadata: { unsuccessful_close_credits_given_back: { ...mark, settled_at: expect.any(String), settled_by: "Kiss Anna" } } },
    ])
  })

  it("the control: Medusa's own order update refuses it", async () => {
    const { container } = world(canceled, AMOUNT)
    const update = updateOrderWorkflow(container).run({ input: { id: "order_1", user_id: "user_1", metadata: { a: 1 } } })
    expect(await messageOf(update)).toMatch(/has been canceled/)
  })
})
