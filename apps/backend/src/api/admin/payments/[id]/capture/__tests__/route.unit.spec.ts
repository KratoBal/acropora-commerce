const captureRun = jest.fn()
jest.mock("@medusajs/medusa/core-flows", () => ({ capturePaymentWorkflow: () => ({ run: captureRun }) }))
jest.mock("../../../../../../workflows/utils/admin-capture-guard-operations", () => ({ adminCaptureOperations: jest.fn() }))
jest.mock("../../../../../../workflows/utils/order-payment/lock", () => ({ orderPaymentLock: jest.fn() }))

import { adminCaptureOperations } from "../../../../../../workflows/utils/admin-capture-guard-operations"
import { orderPaymentLock } from "../../../../../../workflows/utils/order-payment/lock"
import { POST } from "../route"

/**
 * THE ADMIN'S OWN CAPTURE (card ebd2383d). WHAT TURNS THIS RED: the money taken outside the order's payment lock (a call-off beside it
 * then cancels the order and keeps the money); a payment on no order refused for want of a lock; an answer or an input unlike Medusa's.
 */
const call = async (order: { id: string; total: number } | null) => {
  const trail: string[] = []
  let held = false
  ;(orderPaymentLock as jest.Mock).mockReturnValue(async (orderId: string, job: () => Promise<unknown>) => {
    trail.push(`lock ${orderId}`)
    held = true
    return job().finally(() => {
      held = false
    })
  })
  ;(adminCaptureOperations as jest.Mock).mockReturnValue({ load: async () => ({ provider_id: "x", amount: 1, captured: 0, order }) })
  captureRun.mockReset().mockImplementation(async () => void trail.push(`capture ${held ? "locked" : "UNLOCKED"}`))
  const sent: unknown[] = []
  const res = { status: (code: number) => ({ json: (body: unknown) => void sent.push(code, body) }) }
  const graph = jest.fn(async () => ({ data: [{ id: "pay_1", amount: 100 }] }))
  const req = {
    params: { id: "pay_1" },
    auth_context: { actor_id: "user_1" },
    validatedBody: { amount: 100 },
    queryConfig: { fields: ["id", "amount"] },
    scope: { resolve: () => ({ graph }) },
  }
  await POST(req as never, res as never)
  return { trail, sent, graph }
}

describe("POST /admin/payments/:id/capture", () => {
  it("captures inside the order's lock, with Medusa's input and answer", async () => {
    const { trail, sent, graph } = await call({ id: "order_1", total: 100 })
    expect(trail).toEqual(["lock order_1", "capture locked"])
    expect(captureRun).toHaveBeenCalledWith({ input: { payment_id: "pay_1", captured_by: "user_1", amount: 100 } })
    expect(sent).toEqual([200, { payment: { id: "pay_1", amount: 100 } }])
    expect(graph).toHaveBeenCalledWith({ entity: "payment", filters: { id: "pay_1" }, fields: ["id", "amount"] })
  })

  it("a payment on no order is captured without a lock", async () => {
    expect((await call(null)).trail).toEqual(["capture UNLOCKED"])
  })
})
