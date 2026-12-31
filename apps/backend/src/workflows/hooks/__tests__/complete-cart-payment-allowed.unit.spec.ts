/**
 * THE COMPLETE-CART HOOK APPLIES THE PAYMENT OFFER (card d31a66a3, slice 0). What must fail: the hook not calling the check, so a cart paid with a
 * provider the offer hides is placed by the stock `/complete` and by `complete-split` alike (measured 2026-11-25, HTTP 200 both); the refusal
 * coming AFTER the points or the gift card were taken (a refused placement must take nothing); an offered provider refused.
 */
let completeValidate: undefined | ((...a: any[]) => any)

jest.mock("@medusajs/medusa/core-flows", () => ({
  completeCartWorkflow: {
    hooks: {
      validate: (fn: any) => {
        completeValidate = fn
      },
    },
  },
}))
jest.mock("../../utils/aszf-guard", () => ({ guardAszf: () => ({ action: "allow" }) }))
jest.mock("../../utils/assert-cart-not-mixed", () => ({ assertCartNotMixed: async () => undefined }))
const giftCardPlaceable = jest.fn(async (_cartId: string, _container: unknown) => undefined)
jest.mock("../../utils/gift-card-purchase-guards", () => ({
  assertGiftCardCartPlaceable: (cartId: string, container: unknown) => giftCardPlaceable(cartId, container),
}))
const productsInStock = jest.fn(async (_container: unknown, _cartId: string) => undefined)
jest.mock("../../utils/sold-lines-of-cart", () => ({
  assertProductsInStock: (container: unknown, cartId: string) => productsInStock(container, cartId),
}))
jest.mock("../../utils/locker-rule", () => ({ assertCartPointsFitLocker: async () => undefined }))
jest.mock("../../utils/assert-card-share", () => ({ assertCardShare: async () => undefined }))
jest.mock("../../utils/cod-fee-reconciliation", () => ({ assertCashOnDeliveryFeeMatchesPayment: () => undefined }))
jest.mock("../../utils/personal-discount-coupon", () => ({ assertCartHasNoCouponWithPersonalDiscount: async () => undefined }))
jest.mock("../../utils/cart-hold", () => ({ assertNoForeignHold: async () => undefined }))
jest.mock("../../utils/load-cart-shipping-decision", () => ({ loadCartShippingDecision: async () => ({ split_line_ids: [] }) }))
jest.mock("../../utils/resolve-cart-payment-context", () => ({
  resolveCartPaymentContext: async () => ({
    cash_on_delivery_fee: 0,
    shipping_roles: ["COURIER"],
    allowed_payment_roles: ["ONLINE_CARD", "COD"],
    allowed_payment_providers: [
      { id: "pp_stripe_stripe", role: "ONLINE_CARD" },
      { id: "pp_acropora_cod", role: "COD" },
    ],
  }),
}))
const calls: string[] = []
jest.mock("../../utils/redeem-cart-loyalty", () => ({
  redeemCartLoyalty: async () => void calls.push("redeem-loyalty"),
  voidCartLoyaltyRedemption: async () => undefined,
}))
jest.mock("../../utils/redeem-cart-gift-card", () => ({
  redeemCartGiftCard: async () => void calls.push("redeem-gift"),
  voidCartGiftCardRedemption: async () => undefined,
}))

beforeAll(() => {
  require("../complete-cart-cod-fee")
})
beforeEach(() => {
  calls.length = 0
})

const cartWith = (provider: string, status = "pending") => ({
  id: "cart_1",
  metadata: null,
  items: [],
  payment_collection: { payment_sessions: [{ provider_id: provider, status }] },
})
const run = (cart: unknown) => completeValidate!({ cart }, { container: { resolve: () => ({ warn: () => undefined }) } })

describe("the complete-cart hook and the payment offer", () => {
  it("a provider the offer hides stops the placement, and nothing was taken before it (no points, no gift card)", async () => {
    for (const provider of ["pp_acropora_transfer", "pp_system_default"]) {
      await expect(run(cartWith(provider))).rejects.toThrow(/fizetési mód ehhez a rendeléshez nem érhető el/)
    }
    expect(calls).toEqual([])
  })

  it("an offered provider is placed, and then the redemptions run", async () => {
    await expect(run(cartWith("pp_stripe_stripe"))).resolves.toBeDefined()
    expect(calls).toEqual(["redeem-loyalty", "redeem-gift"])
  })

  // 1451a856: Medusa checks the stock line by line; the sum per product is asked on every placement, before anything is taken
  it("the stock sum per product is asked with the cart, and its refusal stops the placement before the redemptions", async () => {
    productsInStock.mockClear()
    productsInStock.mockRejectedValueOnce(new Error("not_enough_stock:[]"))
    await expect(run(cartWith("pp_stripe_stripe"))).rejects.toThrow("not_enough_stock")
    expect(productsInStock.mock.calls[0]![1]).toBe("cart_1")
    expect(calls).toEqual([])
  })

  // fc2b3d19: a gift-card cart's rule (nothing beside it, no gift card or points) is asked on every placement, before anything is taken
  it("the gift-card cart's rule is asked with the cart, and its refusal stops the placement before the redemptions", async () => {
    giftCardPlaceable.mockClear()
    await run(cartWith("pp_stripe_stripe"))
    expect(giftCardPlaceable.mock.calls.map((call) => call[0])).toEqual(["cart_1"])
    calls.length = 0
    giftCardPlaceable.mockImplementationOnce(async () => {
      throw new Error("csak bankkártyával")
    })
    await expect(run(cartWith("pp_stripe_stripe"))).rejects.toThrow("csak bankkártyával")
    expect(calls).toEqual([])
  })
})

// card 125456f5: a carrier method without a phone number is not placed, whatever the route; the card path is let through (the money may be held)
describe("the complete-cart hook and the delivery phone", () => {
  const FOXPOST = "so_01M0K783R7D71AKJXC5D0SQ1SN"
  const withMethod = (provider: string, phone: string | null) => ({
    ...cartWith(provider),
    shipping_methods: [{ shipping_option_id: FOXPOST }],
    shipping_address: { phone },
    billing_address: null,
  })

  it("cash on delivery without a phone is refused before anything is taken; with one it is placed", async () => {
    await expect(run(withMethod("pp_acropora_cod", null))).rejects.toThrow(/delivery_phone_missing/)
    expect(calls).toEqual([])
    await expect(run(withMethod("pp_acropora_cod", "+36201234567"))).resolves.toBeDefined()
  })

  it("the card path passes: its net is at the intent", async () => {
    await expect(run(withMethod("pp_stripe_stripe", null))).resolves.toBeDefined()
  })
})
