let splitLines: string[] = []
const refreshed: string[] = []
jest.mock("@medusajs/medusa/core-flows", () => ({
  createCartCreditLinesWorkflow: () => ({ run: async () => undefined }),
  deleteCartCreditLinesWorkflow: () => ({ run: async () => undefined }),
  refreshPaymentCollectionForCartWorkflow: () => ({
    run: async ({ input }: { input: { cart_id: string } }) => {
      refreshed.push(`payment:${input.cart_id}`)
    },
  }),
  refreshCartItemsWorkflow: () => ({
    run: async ({ input }: { input: { cart_id: string } }) => {
      refreshed.push(`cart:${input.cart_id}`)
    },
  }),
}))
jest.mock("../../../../../../workflows/utils/resolve-cart-shipping-class", () => ({
  resolveCartShippingClass: async () => ({ split_line_ids: splitLines }),
}))

import { DELETE, POST } from "../route"

/**
 * EVERY 4xx ANSWER OF THE GIFT CARD ROUTE CARRIES A CODE (t-20261203-backend-4xx-kod): the storefront picks the customer's
 * sentence from its dictionary by the code, in the customer's language. What must fail: an answer without a code (a missing cart and an
 * already ordered cart had none: the English shop showed the Hungarian sentence); a code changing (the storefront's map depends on
 * them); two refusals sharing a code; the Hungarian `message` disappearing (the logs read it).
 */
type Answer = { status: number; body: { code?: string; message?: string } }

const call = async (
  method: typeof POST | typeof DELETE,
  cart: Record<string, unknown> | null,
  card: Record<string, unknown> | null = null
): Promise<Answer> => {
  const res: any = {}
  res.status = (code: number) => ((res.statusCode = code), res)
  res.json = (body: unknown) => ((res.body = body), res)
  await method(
    {
      params: { id: "cart_1" },
      validatedBody: { code: "ABCD" },
      scope: {
        resolve: (key: string) =>
          key === "query"
            ? { graph: async () => ({ data: cart ? [cart] : [] }) }
            : { retrieveGiftCardByCode: async () => card },
      },
    } as never,
    res
  )
  return { status: res.statusCode, body: res.body }
}

const openCart = (over: Record<string, unknown> = {}) => ({
  id: "cart_1",
  completed_at: null,
  currency_code: "huf",
  total: 5_000,
  credit_line_total: 0,
  credit_lines: [],
  items: [],
  ...over,
})
const usableCard = (over: Record<string, unknown> = {}) => ({
  id: "gc_1",
  status: "active",
  balance: 10_000,
  expires_at: null,
  currency_code: "huf",
  code_last4: "ABCD",
  ...over,
})

beforeEach(() => {
  splitLines = []
  refreshed.length = 0
})

describe("POST /store/carts/:id/gift-card: every refusal has a code", () => {
  it("no cart, a cart that already became an order, a mixed cart, points on the cart, an unusable code, nothing to pay", async () => {
    splitLines = []
    const noCart = await call(POST, null)
    const ordered = await call(POST, openCart({ completed_at: "2026-12-03T08:00:00.000Z" }))
    splitLines = ["li_1"]
    const mixed = await call(POST, openCart())
    splitLines = []
    const points = await call(POST, openCart({ credit_lines: [{ id: "cl", amount: 1, reference: "loyalty_points", metadata: { points: 1 } }] }))
    const unusable = await call(POST, openCart(), null)
    const nothing = await call(POST, openCart({ total: 0, credit_line_total: 0 }), usableCard())
    expect([noCart, ordered, mixed, points, unusable, nothing].map((a) => [a.status, a.body.code])).toEqual([
      [404, "cart_not_found"],
      [409, "cart_already_ordered"],
      [409, "gift_card_mixed_cart"],
      [409, "gift_card_with_loyalty"],
      [400, "gift_card_unusable"],
      [409, "gift_card_nothing_to_pay"],
    ])
    for (const a of [noCart, ordered, mixed, points, unusable, nothing]) expect(a.body.message).toMatch(/\S/)
  })

  // fc2b3d19: a gift card is bought by card only, never with another gift card; the code is checked before the card is even looked up
  it("refuses a cart that buys a gift card", async () => {
    const buying = await call(POST, openCart({ items: [{ id: "li_g", metadata: { acropora_line_item_kind: "gift_card" } }] }), usableCard())
    expect([buying.status, buying.body.code]).toEqual([409, "gift_card_purchase_no_credit"])
  })

  it("the codes are all different, and the sentences stay Hungarian", async () => {
    const noCart = await call(POST, null)
    const ordered = await call(POST, openCart({ completed_at: "x" }))
    expect(noCart.body.code).not.toBe(ordered.body.code)
    expect(noCart.body.message).toBe("Nincs ilyen kosár.")
    expect(ordered.body.message).toBe("Ebből a kosárból már rendelés lett.")
  })
})

describe("DELETE /store/carts/:id/gift-card: every refusal has a code too", () => {
  it("no cart, a cart that already became an order", async () => {
    const noCart = await call(DELETE, null)
    const ordered = await call(DELETE, openCart({ completed_at: "2026-12-03T08:00:00.000Z" }))
    expect([noCart, ordered].map((a) => [a.status, a.body.code])).toEqual([
      [404, "cart_not_found"],
      [409, "cart_already_ordered"],
    ])
  })
})

/**
 * PUTTING ON AND TAKING OFF A CARD REFRESHES THE WHOLE CART (card 0a1b0ee6). A card put on a cash-on-delivery cart left the fee on,
 * paid by the card, until the next cart operation, and the completion refused the cart meanwhile (measured on the test shop,
 * 2026-12-14). The cart refresh runs the cart hooks (the fee comes off, the credit is fitted) and then the payment collection's own
 * refresh. THE ORDER MATTERS (measured on the test shop after #1046): the hook runs before the cart refresh's own payment-collection
 * step, so the stale cash-on-delivery session must be dropped FIRST, by a payment-collection refresh, or the hook keeps the fee. What
 * turns this red: one of the two refreshes missing, or the two swapped.
 */
describe("the gift card route refreshes the whole cart", () => {
  it("after putting a card on, and after taking it off, once, for this cart", async () => {
    const put = await call(POST, openCart(), usableCard())
    // no refusal: the answer is the cart's state, with no status code set (Medusa's own 200)
    expect(put.status).toBeUndefined()
    expect(put.body).toHaveProperty("total")
    // the payment collection FIRST (it drops the stale cash-on-delivery session), then the cart (its hook takes the fee off)
    expect(refreshed).toEqual(["payment:cart_1", "cart:cart_1"])
    const off = await call(DELETE, openCart())
    expect(off.status).toBeUndefined()
    expect(off.body).toHaveProperty("total")
    expect(refreshed).toEqual(["payment:cart_1", "cart:cart_1", "payment:cart_1", "cart:cart_1"])
  })
})
