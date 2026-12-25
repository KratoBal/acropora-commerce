const run = jest.fn()
jest.mock("@medusajs/medusa/core-flows", () => ({ refundPaymentWorkflow: () => ({ run }) }))

import { orderCancelOperations } from "../order-cancel-guard-operations"
import { CANCEL_REFUND_NOTE } from "../order-cancel-guard"

/*
  WHAT TURNS THIS RED (card 422d87e9): a refund booked by the cancellation without its note. On a bank transfer it then reads as
  money a person never sent back, or hides what they did send before.
*/
it("the cancellation's own refund carries its note", async () => {
  await orderCancelOperations({} as never, "user_1").refund("pay_1", 3500)
  expect(run).toHaveBeenCalledWith({ input: { payment_id: "pay_1", amount: 3500, created_by: "user_1", note: CANCEL_REFUND_NOTE } })
})
