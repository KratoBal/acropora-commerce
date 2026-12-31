const startCardPayment = jest.fn(async () => ({ payment_url: null, total: 21950 }))
const sharedPaymentOperations = jest.fn(() => ({ ops: true }))

jest.mock("../../../../../../workflows/utils/split-completion", () => ({
  ...jest.requireActual("../../../../../../workflows/utils/split-completion"),
  startCardPayment: (...args: unknown[]) => (startCardPayment as any)(...args),
}))
jest.mock("../../../../../../workflows/utils/split-completion-operations", () => ({
  sharedPaymentOperations: (...args: unknown[]) => (sharedPaymentOperations as any)(...args),
}))

const shortageOfCart = jest.fn(async () => ({ sold: [] as unknown[], short: [] as unknown[] }))
jest.mock("../../../../../../workflows/utils/sold-lines-of-cart", () => ({
  shortageOfCart: (...args: unknown[]) => (shortageOfCart as any)(...args),
}))

const guards: string[] = []
let refusing: string | null = null
const guard = (name: string) => async (_scope: unknown, cartId: string) => {
  guards.push(`${name}:${cartId}`)
  if (refusing === name) throw new Error(`${name} refused`)
}
jest.mock("../../../../../../workflows/utils/cart-credit-guard", () => ({
  refuseCreditOnMixedCart: (...a: [unknown, string]) => guard("mixed")(...a),
  refusePointsWithoutBalance: (...a: [unknown, string]) => guard("balance")(...a),
}))

import { STRIPE_SHARE } from "../../../../../../workflows/utils/split-completion"
import { POST } from "../route"

/**
 * THE STRIPE START (Balázs 2026-10-01: one Stripe payment for both orders).
 * What must fail: a provider but Stripe, or Stripe when it is not listed; a
 * share but Stripe's used; the lock open without ACROPORA_STRIPE_MIXED_CART=true.
 */
const call = async (env: Record<string, string>, body: unknown = { seen_total: 21950 }) => {
  startCardPayment.mockClear()
  const saved = { ...process.env }
  Object.assign(process.env, { ACROPORA_SO_PICKUP: "so_bolt", ...env })
  const res = { json: jest.fn() }
  try {
    await POST({ params: { id: "cart_1" }, body, scope: {} } as never, res as never)
  } finally {
    process.env = saved
  }
  return { config: (startCardPayment.mock.calls[0] as unknown[])[2], res }
}

describe("POST /store/carts/:id/stripe-start", () => {
  it("starts with Stripe by name and its share; the lock is closed by default", async () => {
    const { config, res } = await call({
      ACROPORA_PP_ONLINE_CARD: "pp_masik_kartya,pp_stripe_stripe",
    })
    expect(config).toEqual({ providerId: "pp_stripe_stripe", share: STRIPE_SHARE, allowSplit: false, seenTotal: 21950 })
    expect((sharedPaymentOperations.mock.calls[0] as unknown[])[1]).toEqual({ storePickupOptionId: "so_bolt" })
    expect(res.json).toHaveBeenCalledWith({ payment_url: null, total: 21950 })
  })

  // card 6007ea6d: only a number is a total; anything else is a page that did not say, which starts no payment
  it.each([[{}], [undefined], [{ seen_total: "21950" }], [{ seen_total: null }]])(
    "a request that does not say the page's total: %j",
    async (body) => {
      expect((await call({ ACROPORA_PP_ONLINE_CARD: "pp_stripe_stripe" }, body ?? null)).config).toMatchObject({
        seenTotal: null,
      })
    }
  )

  it("the lock opens only with ACROPORA_STRIPE_MIXED_CART=true", async () => {
    const env = { ACROPORA_PP_ONLINE_CARD: "pp_stripe_stripe" }
    expect((await call({ ...env, ACROPORA_STRIPE_MIXED_CART: "true" })).config).toMatchObject({ allowSplit: true })
    expect((await call({ ...env, ACROPORA_STRIPE_MIXED_CART: "1" })).config).toMatchObject({ allowSplit: false })
  })

  it("a cart short of stock is refused by name before any intent exists", async () => {
    const env = { ACROPORA_PP_ONLINE_CARD: "pp_stripe_stripe" }
    shortageOfCart.mockResolvedValueOnce({ sold: [], short: [{ title: "Reef só 5 kg" }] })
    await expect(call(env)).rejects.toMatchObject({
      type: "not_allowed",
      message: 'not_enough_stock:[{"title":"Reef só 5 kg"}]',
    })
    shortageOfCart.mockResolvedValueOnce({ sold: [{ title: "Egyedi korall", handle: "egyedi" }], short: [] })
    await expect(call(env)).rejects.toMatchObject({
      message: 'unique_piece_sold:[{"title":"Egyedi korall","handle":"egyedi"}]',
    })
    expect(startCardPayment).not.toHaveBeenCalled()
    expect(shortageOfCart).toHaveBeenLastCalledWith({}, "cart_1")
  })

  // the split and the hold both begin in `startCardPayment`
  it.each(["mixed", "balance"])("a cart whose credit is refused (%s) starts no payment", async (name) => {
    guards.length = 0
    expect((await call({ ACROPORA_PP_ONLINE_CARD: "pp_stripe_stripe" })).config).toBeDefined()
    expect(guards).toEqual(["mixed:cart_1", "balance:cart_1"])
    refusing = name
    try {
      await expect(call({ ACROPORA_PP_ONLINE_CARD: "pp_stripe_stripe" })).rejects.toThrow(`${name} refused`)
    } finally {
      refusing = null
    }
    expect(startCardPayment).not.toHaveBeenCalled()
  })

  it("not listed for the card role: not configured", async () => {
    expect((await call({ ACROPORA_PP_ONLINE_CARD: "pp_masik_kartya" })).config).toMatchObject({
      providerId: "",
    })
  })
})
