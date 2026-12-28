import middlewares from "../middlewares"
import { giftCardSaleBeforeCardStart, giftCardSaleBeforeSession } from "../refuse-gift-card-sale"
import { aszfBeforeCardSession, aszfBeforeCardStart } from "../require-aszf-acceptance"

const ENV = { ...process.env }
beforeEach(() => {
  process.env.STRIPE_API_KEY = "sk_live_abc123"
  delete process.env.ACROPORA_GIFT_CARD_LIVE
})
afterAll(() => {
  process.env = ENV
})

const giftLine = { metadata: { acropora_line_item_kind: "gift_card" } }
const goods = { variant_id: "v1", metadata: null }

const call = async (middleware: typeof giftCardSaleBeforeCardStart, items: unknown[], credit_lines: unknown[] = [], cartOfCollection: unknown = { id: "cart_1" }) => {
  const reads: string[] = []
  const graph = async ({ entity, filters }: { entity: string; filters: { id: string } }) => {
    reads.push(`${entity}:${filters.id}`)
    return { data: entity === "payment_collection" ? [{ id: filters.id, cart: cartOfCollection }] : [{ id: filters.id, items, credit_lines }] }
  }
  const res: any = { statusCode: 0 }
  res.status = (code: number) => ((res.statusCode = code), res)
  res.json = (b: unknown) => ((res.body = b), res)
  const next = jest.fn()
  const id = middleware === giftCardSaleBeforeSession ? "paycol_1" : "cart_1"
  await middleware({ params: { id }, body: { provider_id: "pp_stripe_stripe" }, scope: { resolve: () => ({ graph }) } } as never, res, next)
  return { res, next, reads }
}

/*
  NO MONEY IS HELD FOR A GIFT CARD THAT IS NOT ON SALE (card 7d973b2c). WHAT TURNS THIS RED: a payment started for such a cart by either
  door; a cart paid WITH a gift card, or an ordinary one, stopped; a read made while cards are on sale; a door left without its guard, or
  the guard placed after the payment is touched.
*/
describe.each([
  ["stripe-start", giftCardSaleBeforeCardStart],
  ["a session on the payment collection", giftCardSaleBeforeSession],
])("%s", (_name, middleware) => {
  it("refuses a cart that buys a card, in a sentence with its code", async () => {
    const { res, next } = await call(middleware, [giftLine])
    expect(res.statusCode).toBe(409)
    expect(res.body).toEqual({
      type: "not_allowed",
      code: "gift_card_sale_off",
      message: "gift_card_sale_off: Ajándékkártya most nem vásárolható.",
    })
    expect(next).not.toHaveBeenCalled()
  })

  it("lets goods through, also when a gift card pays them", async () => {
    expect((await call(middleware, [goods])).next).toHaveBeenCalledTimes(1)
    expect((await call(middleware, [goods], [{ reference: "gift_card" }])).next).toHaveBeenCalledTimes(1)
  })

  it("on sale: passes and reads nothing", async () => {
    process.env.ACROPORA_GIFT_CARD_LIVE = "on"
    const { next, reads } = await call(middleware, [giftLine])
    expect(next).toHaveBeenCalledTimes(1)
    expect(reads).toEqual([])
  })
})

it("a collection without a cart (an order's own payment) passes", async () => {
  expect((await call(giftCardSaleBeforeSession, [giftLine], [], null)).next).toHaveBeenCalledTimes(1)
})

it("both doors carry the guard, before anything else looks at the payment", () => {
  const on = (matcher: string) => (middlewares.routes ?? []).find((r) => r.matcher === matcher)?.middlewares ?? []
  const start = on("/store/carts/:id/stripe-start")
  expect(start.indexOf(giftCardSaleBeforeCardStart as never)).toBe(0)
  expect(start).toContain(aszfBeforeCardStart)
  const session = on("/store/payment-collections/:id/payment-sessions")
  expect(session.indexOf(giftCardSaleBeforeSession as never)).toBeGreaterThan(-1)
  expect(session.indexOf(giftCardSaleBeforeSession as never)).toBeLessThan(session.indexOf(aszfBeforeCardSession as never))
})
