import { Modules } from "@medusajs/framework/utils"
import { asValue, createContainer } from "awilix"

const captureRun = jest.fn()
const cancelRun = jest.fn()
const refundRun = jest.fn()
jest.mock("@medusajs/medusa/core-flows", () => ({
  ...jest.requireActual("@medusajs/medusa/core-flows"),
  capturePaymentWorkflow: jest.fn(() => ({ run: captureRun })),
  cancelOrderWorkflow: jest.fn(() => ({ run: cancelRun })),
  refundPaymentWorkflow: jest.fn(() => ({ run: refundRun })),
}))

import { GIFT_CARD_MODULE } from "../../modules/gift-card"
import { ORDER_BUSINESS_STATUS_MODULE } from "../../modules/order-business-status"
import { transitionOrderBusinessStatusWorkflow } from "../transition-order-business-status"

/*
  "KISZÁLLÍTÁS" AND "SIKERTELENÜL LEZÁRT" PRESSED AT ONCE (card ebd2383d). The real status workflow for both, on one card order, beside a
  stand-in of Medusa and Stripe that does what was read in their code and measured on the test shop: the capture's row is written BEFORE
  Stripe answers, and Medusa's cancel swallows a refund or a release that Stripe refuses and cancels the order all the same.

  WHAT TURNS THIS RED: any order canceled while its money stays, whatever the distance between the two; a canceled order sent on its way.
  THE CONTROL: with a lock that keeps nobody out the same model must keep the money at some distance, otherwise it proves nothing.
*/
const TOTAL = 33490
const saved = { key: process.env.STRIPE_API_KEY, fetch: global.fetch }
beforeAll(() => {
  process.env.STRIPE_API_KEY = "teszt"
})
afterAll(() => {
  if (saved.key === undefined) delete process.env.STRIPE_API_KEY
  else process.env.STRIPE_API_KEY = saved.key
  global.fetch = saved.fetch
})
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** One at a time by key, as the Redis lock. */
const realLock = () => {
  const last = new Map<string, Promise<unknown>>()
  return async (key: string, job: () => Promise<unknown>) => {
    const before = last.get(key) ?? Promise.resolve()
    const mine = before.catch(() => undefined).then(job)
    last.set(key, mine)
    return mine
  }
}
const noLock = () => async (_key: string, job: () => Promise<unknown>) => job()

const race = async (distance: number, lock: (key: string, job: () => Promise<unknown>) => Promise<unknown>) => {
  // the shop's records, and Stripe's own state
  const shop = { status: "pending", business: "confirmed", captured: 0, refunded: 0, released: false }
  let stripe: "held" | "charged" | "refunded" | "released" = "held"
  const moves: string[] = []

  const stripeRefund = async () => {
    await wait(6)
    if (stripe !== "charged") throw new Error("This uncaptured Charge was created by a PaymentIntent")
    stripe = "refunded"
    shop.refunded = TOTAL
  }
  const stripeRelease = async () => {
    await wait(6)
    if (stripe !== "held" && stripe !== "released") throw new Error("status of succeeded")
    stripe = "released"
    shop.released = true
  }
  // the call-off asks Stripe itself what it took
  global.fetch = (async () => {
    await wait(2)
    const took = stripe === "charged" || stripe === "refunded"
    const intent = {
      status: took ? "succeeded" : stripe === "held" ? "requires_capture" : "canceled",
      currency: "huf",
      amount_received: took ? TOTAL * 100 : 0,
      latest_charge: { amount: TOTAL * 100, amount_refunded: stripe === "refunded" ? TOTAL * 100 : 0 },
    }
    return new Response(JSON.stringify(intent), { status: 200 })
  }) as never
  captureRun.mockReset().mockImplementation(async () => {
    if (shop.released) throw new Error("The payment has been canceled.")
    shop.captured = TOTAL
    await wait(12)
    if (stripe !== "held") {
      shop.captured = 0
      throw new Error("status of canceled")
    }
    stripe = "charged"
    await wait(2)
  })
  refundRun.mockReset().mockImplementation(stripeRefund)
  cancelRun.mockReset().mockImplementation(async () => {
    await wait(2)
    const captured = shop.captured - shop.refunded
    await wait(2)
    await (captured > 0 ? stripeRefund() : shop.captured ? Promise.resolve() : stripeRelease()).catch(() => undefined)
    shop.status = "canceled"
  })

  const order = () => ({
    id: "order_1",
    status: shop.status,
    total: TOTAL,
    currency_code: "huf",
    metadata: {},
    fulfillments: [],
    credit_lines: [],
    payment_collections: [
      {
        id: "pay_col_1",
        status: "authorized",
        payments: [
          {
            id: "pay_1",
            provider_id: "pp_stripe_stripe",
            amount: TOTAL,
            data: { id: "pi_1" },
            created_at: "2026-12-29T07:00:00.000Z",
            canceled_at: shop.released ? "2026-12-29T07:01:00.000Z" : null,
            captures: shop.captured ? [{ amount: shop.captured }] : [],
            refunds: shop.refunded ? [{ amount: shop.refunded }] : [],
          },
        ],
      },
    ],
  })
  const marks: Record<string, unknown>[] = []
  const container = createContainer()
  container.register({
    logger: asValue({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }),
    query: asValue({
      graph: async () => {
        await wait(1)
        return { data: [order()] }
      },
    }),
    [Modules.LOCKING]: asValue({ execute: lock }),
    [Modules.PAYMENT]: asValue({
      capturePayment: async ({ amount }: { amount: number }) => {
        shop.captured = amount
      },
    }),
    [Modules.ORDER]: asValue({ updateOrders: async (rows: { metadata: Record<string, unknown> }[]) => void marks.push(rows[0].metadata) }),
    [GIFT_CARD_MODULE]: asValue({ recallPurchasedGiftCard: async () => ({ action: "none" }) }),
    [ORDER_BUSINESS_STATUS_MODULE]: asValue({
      assertTransitionAllowed: async () => undefined,
      listOrderBusinessStatusModels: async () => [{ status: shop.business }],
      transitionOrderBusinessStatus: async ({ to }: { to: string }) => {
        if (shop.business === "closed_unsuccessfully") throw new Error(`closed_unsuccessfully cannot transition to ${to}`)
        if (to === "out_for_delivery" && shop.status === "canceled") moves.push("a canceled order was sent on its way")
        shop.business = to
        return { id: "obs_1", status: to }
      },
    }),
  })
  const press = (to: string) =>
    transitionOrderBusinessStatusWorkflow(container as never)
      .run({ input: { order_id: "order_1", to: to as never, actor: "admin", source: "admin" } })
      .then(
        () => "ok",
        (error: { message?: string }) => String(error?.message ?? error),
      )
  const [capture, callOff] = await Promise.all([
    wait(Math.max(0, -distance)).then(() => press("out_for_delivery")),
    wait(Math.max(0, distance)).then(() => press("closed_unsuccessfully")),
  ])
  return { distance, capture, callOff, stripe: stripe as string, order: shop.status, marks, moves }
}

const DISTANCES = Array.from({ length: 41 }, (_, i) => i - 10)
const keptMoney = (runs: Awaited<ReturnType<typeof race>>[]) =>
  runs.filter((run) => run.order === "canceled" && run.stripe === "charged" && !run.marks.length)

describe("the call-off beside the capture", () => {
  it("the control: with nobody kept out, some distance ends canceled with the card charged", async () => {
    const runs = []
    for (const distance of DISTANCES) runs.push(await race(distance, noLock()))
    expect(runs.filter((run) => run.order === "canceled" && run.stripe === "charged").length).toBeGreaterThan(0)
  })

  it("under the lock no order is canceled with its money kept, at any distance", async () => {
    const runs = []
    for (const distance of DISTANCES) runs.push(await race(distance, realLock()))
    expect(keptMoney(runs)).toEqual([])
    // each order ended canceled with the money back or never taken; nothing needed a person
    expect(new Set(runs.map((run) => `${run.order} ${run.stripe} ${run.callOff} ${run.marks.length}`))).toEqual(
      new Set(["canceled released ok 0", "canceled refunded ok 0"]),
    )
    expect(runs.flatMap((run) => run.moves)).toEqual([])
  })

  it("the capture that comes second takes nothing and says why", async () => {
    const run = await race(-30, realLock())
    expect(run.stripe).toBe("released")
    expect(run.capture).toMatch(/időközben lemondták.*nem vont le pénzt|cannot transition/)
    expect(captureRun).not.toHaveBeenCalled()
  })
})
