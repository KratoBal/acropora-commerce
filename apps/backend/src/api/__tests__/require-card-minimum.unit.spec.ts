import middlewares from "../middlewares"
import { cardMinimumBeforeSession } from "../require-card-minimum"
import { CARD_MINIMUM_MESSAGE } from "../../workflows/utils/card-minimum"
import { STRIPE_PROVIDER_ID } from "../../workflows/utils/stripe-config"

const call = async (amount: number, providerId: string = STRIPE_PROVIDER_ID, currency = "huf") => {
  const res = {
    statusCode: 0,
    sent: undefined as unknown,
    status(code: number) {
      this.statusCode = code
      return this
    },
    json(b: unknown) {
      this.sent = b
    },
  }
  const next = jest.fn()
  const graph = async () => ({ data: [{ id: "pc_1", amount, currency_code: currency }] })
  await cardMinimumBeforeSession({ params: { id: "pc_1" }, body: { provider_id: providerId }, scope: { resolve: () => ({ graph }) } } as never, res as never, next)
  return { res, next }
}

/** MI PIROSÍT: ha a kártyás munkamenet 175 Ft alatt is elindulna, vagy a határ fölött, más módnál megállna. */
describe("the card minimum on the payment session route", () => {
  it("under 175 Ft a card session is refused, with the sentence", async () => {
    for (const amount of [100, 174, 0]) {
      const { res, next } = await call(amount)
      expect(res.statusCode).toBe(400)
      expect((res.sent as { message: string }).message).toBe(CARD_MINIMUM_MESSAGE)
      expect(next).not.toHaveBeenCalled()
    }
  })

  it("from 175 Ft, for another method or another currency the route runs", async () => {
    expect((await call(175)).next).toHaveBeenCalledTimes(1)
    expect((await call(100, "pp_acropora_cod")).next).toHaveBeenCalledTimes(1)
    expect((await call(100, STRIPE_PROVIDER_ID, "eur")).next).toHaveBeenCalledTimes(1)
  })

  it("stands on the payment session route", () => {
    const route = (middlewares.routes ?? []).find((r) => r.matcher === "/store/payment-collections/:id/payment-sessions")
    expect(route?.middlewares).toContain(cardMinimumBeforeSession)
  })
})
