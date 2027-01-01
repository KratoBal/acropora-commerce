/**
 * THE PAGE IS TOLD WHEN A CARD CANNOT PAY THE LINK'S AMOUNT. What must fail: an open link under the card minimum without the flag (the page
 * would show a card field Stripe cannot load); the flag on an amount a card can pay, or on a link that is not open.
 */
const resolved = { current: null as unknown }
jest.mock("../../../../../workflows/utils/order-payment/pay-by-link", () => ({
  resolvePaymentLink: async () => resolved.current,
}))
jest.mock("../../../../../workflows/utils/order-payment/link-config", () => ({
  requirePaymentLinkConfig: () => ({ secret: "x" }),
}))
jest.mock("../../../../../workflows/utils/order-payment/operations", () => ({ payByLinkOperations: () => ({}) }))
jest.mock("../../../../../workflows/utils/webshop-mail/operations", () => ({
  orderMailOperations: () => ({ loadOrder: async () => null }),
}))

import { GET } from "../route"

const answerFor = async (state: string, amount: number) => {
  resolved.current = { state, payload: { amount, expires_at: 0 }, pair: { primary: { order_id: "o" }, pickup: null }, stored: null }
  const res = { json: jest.fn() }
  await GET({ params: { token: "t" }, scope: {} } as never, res as never)
  return res.json.mock.calls[0][0]
}

it("flags an open link under 175 Ft only", async () => {
  expect((await answerFor("open", 174)).card_below_minimum).toBe(true)
  expect(await answerFor("open", 175)).not.toHaveProperty("card_below_minimum")
  expect(await answerFor("paid", 100)).not.toHaveProperty("card_below_minimum")
})
