const cancelRun = jest.fn()
jest.mock("@medusajs/medusa/core-flows", () => ({ cancelOrderWorkflow: () => ({ run: cancelRun }) }))
jest.mock("../../../../../../workflows/utils/order-cancel-guard", () => ({ prepareOrderCancel: jest.fn() }))
jest.mock("../../../../../../workflows/utils/order-cancel-guard-operations", () => ({
  orderCancelOperations: jest.fn(() => ({})),
  moneyAfterCancelOperations: jest.fn(() => ({})),
}))
jest.mock("../../../../../../workflows/utils/money-after-cancel", () => ({ settleMoneyAfterCancel: jest.fn() }))
jest.mock("../../../../../../workflows/utils/order-payment/lock", () => ({ orderPaymentLock: jest.fn() }))

import { MedusaError } from "@medusajs/framework/utils"

import { settleMoneyAfterCancel } from "../../../../../../workflows/utils/money-after-cancel"
import { prepareOrderCancel } from "../../../../../../workflows/utils/order-cancel-guard"
import { orderPaymentLock } from "../../../../../../workflows/utils/order-payment/lock"
import { POST } from "../route"

/**
 * THE ADMIN'S OWN CANCEL. WHAT TURNS THIS RED: Medusa's cancel running after a refused or failed preparation; any of the three parts
 * (the refund before, the cancel, the check after) outside the order's payment lock (card ebd2383d); money that stayed answered as a
 * good cancel; Medusa's own refusal not saying what happened to the sold gift card, or losing its type; a good answer unlike Medusa's.
 */
const trail: string[] = []
let held = false
const note = (step: string) => void trail.push(`${step} ${held ? "locked" : "UNLOCKED"}`)

beforeEach(() => {
  trail.length = 0
  ;(orderPaymentLock as jest.Mock).mockReturnValue(async (orderId: string, job: () => Promise<unknown>) => {
    trail.push(`lock ${orderId}`)
    held = true
    return job().finally(() => {
      held = false
    })
  })
  ;(prepareOrderCancel as jest.Mock).mockReset().mockImplementation(async () => (note("prepare"), { action: "pass", refunded: [] }))
  cancelRun.mockReset().mockImplementation(async () => note("cancel"))
  ;(settleMoneyAfterCancel as jest.Mock).mockReset().mockImplementation(async () => (note("check"), { left: 0 }))
})

const call = async () => {
  const res = {
    statusCode: 0,
    sent: undefined as unknown,
    status(code: number) {
      this.statusCode = code
      return this
    },
    json(body: unknown) {
      this.sent = body
    },
  }
  const graph = jest.fn(async () => ({ data: [{ id: "order_1", status: "canceled" }] }))
  const req = {
    params: { id: "order_1" },
    auth_context: { actor_id: "user_1" },
    queryConfig: { fields: ["id", "status", "total"] },
    scope: { resolve: () => ({ graph }) },
  }
  await POST(req as never, res as never)
  return { answer: [res.statusCode, res.sent], graph }
}

describe("POST /admin/orders/:id/cancel", () => {
  it("prepares, cancels as the person who pressed it and checks the money, all inside the order's lock; answers like Medusa's", async () => {
    const { answer, graph } = await call()
    expect(trail).toEqual(["lock order_1", "prepare locked", "cancel locked", "check locked"])
    expect(settleMoneyAfterCancel).toHaveBeenCalledWith("order_1", {}, "just_canceled")
    expect(cancelRun).toHaveBeenCalledWith({ input: { order_id: "order_1", canceled_by: "user_1" } })
    expect(answer).toEqual([200, { order: { id: "order_1", status: "canceled" } }])
    expect(graph).toHaveBeenCalledWith({ entity: "order", filters: { id: "order_1" }, fields: ["id", "status", "total"] })
  })

  it("a refused or a failed preparation is a 400, and the cancel does not run", async () => {
    ;(prepareOrderCancel as jest.Mock).mockResolvedValueOnce({ action: "refuse", message: "A rendelés nincs törölve: x" })
    expect((await call()).answer).toEqual([400, { type: "not_allowed", message: "A rendelés nincs törölve: x" }])
    ;(prepareOrderCancel as jest.Mock).mockRejectedValueOnce(new Error("query down"))
    expect((await call()).answer).toEqual([400, { type: "not_allowed", message: "A rendelés nincs törölve: query down" }])
    expect(cancelRun).not.toHaveBeenCalled()
  })

  it("money that did not go back is not a good answer: the sentence names it", async () => {
    ;(settleMoneyAfterCancel as jest.Mock).mockResolvedValueOnce({ left: 33490 })
    const { answer } = await call()
    expect(answer).toEqual([400, { type: "not_allowed", message: expect.stringMatching(/le van mondva, de 33490 Ft nem ment vissza/) }])
  })

  it("Medusa's own refusal keeps its type and says what happened to the sold gift card; without one it goes on as it was", async () => {
    const refusal = { type: MedusaError.Types.NOT_ALLOWED, message: "All fulfillments must be canceled." }
    cancelRun.mockRejectedValue(refusal)
    await expect(call()).rejects.toBe(refusal)
    ;(prepareOrderCancel as jest.Mock).mockResolvedValueOnce({ action: "pass", refunded: [], cardNote: " A kiadott ajándékkártya már ki van kapcsolva." })
    await expect(call()).rejects.toMatchObject({
      type: MedusaError.Types.NOT_ALLOWED,
      message: "All fulfillments must be canceled. A kiadott ajándékkártya már ki van kapcsolva.",
    })
    expect(settleMoneyAfterCancel).not.toHaveBeenCalled()
  })

  it("another money step under way is a 409 with its sentence", async () => {
    ;(orderPaymentLock as jest.Mock).mockReturnValue(async () => {
      throw new MedusaError(MedusaError.Types.CONFLICT, "Ezen a rendelésen épp fut egy fizetési művelet")
    })
    expect((await call()).answer).toEqual([409, { type: "conflict", code: "refused", message: "Ezen a rendelésen épp fut egy fizetési művelet" }])
  })
})
