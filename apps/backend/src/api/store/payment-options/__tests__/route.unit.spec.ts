const resolveCartPaymentContext = jest.fn()
const loadCartShippingDecision = jest.fn()

jest.mock("../../../../workflows/utils/resolve-cart-payment-context", () => ({
  resolveCartPaymentContext: (...args: unknown[]) => resolveCartPaymentContext(...args),
}))
jest.mock("../../../../workflows/utils/load-cart-shipping-decision", () => ({
  loadCartShippingDecision: (...args: unknown[]) => loadCartShippingDecision(...args),
}))

import { GET } from "../route"

/**
 * THE OFFER FOR A CART THAT WILL BE SPLIT. What must fail: Stripe offered to a
 * cart with pickup-only lines while its lock is shut, or to one already split
 * (its shipped half names the pickup cart); the other roles lost.
 */
const KINALAT = [
  { id: "pp_stripe_stripe", role: "ONLINE_CARD" },
  { id: "pp_system_default", role: "PAY_AT_STORE" },
]

const call = async (
  splitLineIds: string[],
  metadata: Record<string, unknown> | null = null,
  pickupLines: number = 1
) => {
  resolveCartPaymentContext.mockResolvedValue({
    allowed_payment_roles: ["ONLINE_CARD", "PAY_AT_STORE"],
    allowed_payment_providers: KINALAT,
    selected_payment_role: null,
    cash_on_delivery_fee: 0,
  })
  loadCartShippingDecision.mockResolvedValue({ split_line_ids: splitLineIds })
  // the cart itself, then (when it names one) the linked pickup cart
  const graph = jest.fn(async (query: { filters: { id: string } }) => ({
    data:
      query.filters.id === "cart_1"
        ? [{ id: "cart_1", metadata }]
        : [{ id: query.filters.id, completed_at: null, items: Array.from({ length: pickupLines }, (_, i) => ({ id: `l${i}` })) }],
  }))
  const res = { json: jest.fn() }
  await GET(
    {
      validatedQuery: { cart_id: "cart_1" },
      scope: { resolve: () => ({ graph }) },
    } as never,
    res as never
  )
  return res.json.mock.calls[0][0].payment_options.allowed_payment_providers
}

const answer = async (splitLineIds: string[], env: Record<string, string> = {}) => {
  const saved = { ...process.env }
  Object.assign(process.env, env)
  try {
    resolveCartPaymentContext.mockResolvedValue({
      allowed_payment_roles: ["ONLINE_CARD", "PAY_AT_STORE"],
      allowed_payment_providers: KINALAT,
      selected_payment_role: null,
      cash_on_delivery_fee: 0,
    })
    loadCartShippingDecision.mockResolvedValue({ split_line_ids: splitLineIds })
    const graph = jest.fn(async () => ({ data: [{ id: "cart_1", metadata: null }] }))
    const res = { json: jest.fn() }
    await GET(
      { validatedQuery: { cart_id: "cart_1" }, scope: { resolve: () => ({ graph }) } } as never,
      res as never
    )
    return res.json.mock.calls[0][0].payment_options
  } finally {
    process.env = saved
  }
}

describe("GET /store/payment-options", () => {
  it("a cart that is not split is offered every provider", async () => {
    expect(await call([])).toEqual(KINALAT)
  })

  it("a cart with pickup-only lines is not offered Stripe", async () => {
    expect(await call(["l2"])).toEqual([KINALAT[1]])
  })

  it("an already split shipped cart is not offered Stripe either", async () => {
    expect(await call([], { acropora_pickup_cart_id: "cart_2" })).toEqual([KINALAT[1]])
    // the pickup item dropped after a refused placement: the emptied, still linked cart narrows nothing (card 2dbd6e5f)
    expect(await call([], { acropora_pickup_cart_id: "cart_2" }, 0)).toEqual(KINALAT)
  })

  /*
    THE CHECKOUT KNOWS A MIXED CART, AND STRIPE PAYS IT ONLY BEHIND THE LOCK
    (Balázs 2026-10-01, variant 1). What must fail: no split flag for the
    storefront's split card path; Stripe offered to a mixed cart while the lock
    is closed; Stripe not offered once it is open.
  */
  it("names the split, and offers Stripe on a mixed cart only with the lock open", async () => {
    expect((await answer([])).split).toBe(false)
    const closed = await answer(["l2"])
    expect(closed.split).toBe(true)
    expect(closed.allowed_payment_providers.map((p: { id: string }) => p.id)).not.toContain("pp_stripe_stripe")
    const open = await answer(["l2"], { ACROPORA_STRIPE_MIXED_CART: "true" })
    expect(open.allowed_payment_providers.map((p: { id: string }) => p.id)).toContain("pp_stripe_stripe")
  })
})

/*
  WHAT CASH ON DELIVERY WOULD ADD, BEFORE IT IS CHOSEN (Balázs, 2026-12-14, card 0a1b0ee6): the payment step names the fee on the option.
  What turns this red: the offer missing or 0 while cash on delivery is offered; an amount offered when it is not; a settings failure
  turning into an amount or into a failed answer.
*/
describe("GET /store/payment-options: the cash-on-delivery fee on offer", () => {
  const offer = async (roles: string[], settings: () => Promise<unknown[]>) => {
    resolveCartPaymentContext.mockResolvedValue({
      allowed_payment_roles: roles,
      allowed_payment_providers: KINALAT,
      selected_payment_role: null,
      cash_on_delivery_fee: 0,
    })
    loadCartShippingDecision.mockResolvedValue({ split_line_ids: [] })
    const graph = jest.fn(async () => ({ data: [{ id: "cart_1", metadata: null }] }))
    const res = { json: jest.fn() }
    await GET(
      {
        validatedQuery: { cart_id: "cart_1" },
        scope: {
          resolve: (key: string) =>
            key === "commerce_settings" ? { listCommerceSettings: settings } : { graph },
        },
      } as never,
      res as never
    )
    return res.json.mock.calls[0][0].payment_options
  }

  it("the shop's fee when cash on delivery is offered, while the cart owes none yet", async () => {
    const o = await offer(["ONLINE_CARD", "COD"], async () => [{ key: "cash_on_delivery_fee_huf", value: 450 }])
    expect([o.cash_on_delivery_fee_offer, o.cash_on_delivery_fee]).toEqual([450, 0])
  })

  it("0 when cash on delivery is not offered, and the setting is not read", async () => {
    const settings = jest.fn(async () => [{ value: 450 }])
    const o = await offer(["ONLINE_CARD", "PAY_AT_STORE"], settings)
    expect(o.cash_on_delivery_fee_offer).toBe(0)
    expect(settings).not.toHaveBeenCalled()
  })

  it("null when the setting cannot be read: no amount, and the answer still goes out", async () => {
    const o = await offer(["COD"], async () => {
      throw new Error("db down")
    })
    expect(o.cash_on_delivery_fee_offer).toBeNull()
    expect(o.allowed_payment_roles).toEqual(["COD"])
  })
})

/** MI PIROSÍT: ha a kirakat nem tudná meg, hogy a fizetendő a kártya minimuma alatt van, vagy az utánvét díjával együtt mérné. */
describe("the card minimum in the payment options", () => {
  const options = async (total: number, fee = 0) => {
    resolveCartPaymentContext.mockResolvedValue({
      allowed_payment_roles: ["ONLINE_CARD"],
      allowed_payment_providers: KINALAT,
      selected_payment_role: fee ? "COD" : null,
      cash_on_delivery_fee: fee,
    })
    loadCartShippingDecision.mockResolvedValue({ split_line_ids: [] })
    const graph = jest.fn(async () => ({ data: [{ id: "cart_1", metadata: null, total, currency_code: "huf" }] }))
    const res = { json: jest.fn() }
    await GET({ validatedQuery: { cart_id: "cart_1" }, scope: { resolve: () => ({ graph }) } } as never, res as never)
    return res.json.mock.calls[0][0].payment_options
  }

  it("says the minimum and whether the cart is under it", async () => {
    expect(await options(100)).toMatchObject({ card_minimum_huf: 175, card_below_minimum: true })
    expect(await options(175)).toMatchObject({ card_below_minimum: false })
  })

  it("measures what a card would pay: without the cash-on-delivery fee", async () => {
    expect(await options(550, 450)).toMatchObject({ card_below_minimum: true })
  })
})
