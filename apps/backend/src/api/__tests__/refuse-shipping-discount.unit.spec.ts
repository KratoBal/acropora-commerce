import middlewares from "../middlewares"
import {
  SHIPPING_DISCOUNT_REFUSAL,
  isFreeShippingCoupon,
  refuseShippingDiscount,
  refuseShippingDiscountExceptCoupon,
} from "../refuse-shipping-discount"

const call = (
  body: unknown,
  guard: typeof refuseShippingDiscount = refuseShippingDiscount
) => {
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
  guard({ body } as never, res as never, next)
  return { res, next }
}

/**
 * NO DISCOUNT ON SHIPPING (card 790da0cd). What must fail: a promotion aimed
 * at the shipping goes through on create or on update; a product discount
 * (items, order) is refused; the guard is missing from either admin route.
 */
describe("discounts come off the products only", () => {
  it("refuses a shipping-target promotion, created or changed", () => {
    for (const body of [
      { code: "INGYENSZALLITAS", application_method: { type: "percentage", value: 100, target_type: "shipping_methods" } },
      { application_method: { target_type: "shipping_methods" } },
    ]) {
      const { res, next } = call(body)
      expect(res.statusCode).toBe(400)
      expect(res.sent).toEqual({ type: "invalid_data", message: SHIPPING_DISCOUNT_REFUSAL })
      expect(next).not.toHaveBeenCalled()
    }
  })

  it("lets a product discount and an edit without the method through", () => {
    for (const body of [
      { code: "TIZ", application_method: { type: "percentage", value: 10, target_type: "order" } },
      { application_method: { target_type: "items" } },
      { status: "active" },
      undefined,
    ]) {
      const { res, next } = call(body)
      expect(next).toHaveBeenCalledTimes(1)
      expect(res.statusCode).toBe(0)
    }
  })

  it("stands on both admin routes: the strict guard on the update, the coupon-aware one on the create", () => {
    const guardsOf = (matcher: string) =>
      (middlewares.routes ?? [])
        .filter((r) => r.matcher === matcher)
        .flatMap((r) => (r.middlewares ?? []) as unknown[])
    expect(guardsOf("/admin/promotions")).toContain(refuseShippingDiscountExceptCoupon)
    expect(guardsOf("/admin/promotions")).not.toContain(refuseShippingDiscount)
    expect(guardsOf("/admin/promotions/:id")).toContain(refuseShippingDiscount)
    expect(guardsOf("/admin/promotions/:id")).not.toContain(refuseShippingDiscountExceptCoupon)
  })
})

/**
 * THE FREE-SHIPPING COUPON (card 2cc0fb18; Balázs, 2026-12-12). What must fail: the coupon shape is refused on create
 * (the YouTube members' coupon could not move over); a partial, an automatic, a codeless or a non-standard shipping
 * promotion gets through on create; the exception leaks to a product discount's refusal path or to the update route.
 */
const freeShipping = (overrides: Record<string, unknown> = {}) => ({
  code: "YOUTUBE-FOXPOST",
  type: "standard",
  is_automatic: false,
  application_method: {
    type: "percentage",
    value: 100,
    target_type: "shipping_methods",
    allocation: "each",
    target_rules: [{ attribute: "shipping_option_id", operator: "in", values: ["so_1"] }],
  },
  ...overrides,
})

describe("a free-shipping coupon may be created", () => {
  it("lets exactly the free-shipping coupon shape through on create, with or without a type and a rule", () => {
    for (const body of [
      freeShipping(),
      freeShipping({ type: undefined }),
      freeShipping({ application_method: { type: "percentage", value: "100", target_type: "shipping_methods" } }),
    ]) {
      const { res, next } = call(body, refuseShippingDiscountExceptCoupon)
      expect(next).toHaveBeenCalledTimes(1)
      expect(res.statusCode).toBe(0)
    }
  })

  it("still refuses every other shipping-aimed promotion on create", () => {
    const method = (extra: Record<string, unknown>) => ({
      type: "percentage",
      value: 100,
      target_type: "shipping_methods",
      ...extra,
    })
    for (const body of [
      freeShipping({ application_method: method({ value: 50 }) }),
      freeShipping({ application_method: method({ type: "fixed", value: 1000 }) }),
      // a fix 100 forint nem "100 százalék": a típus nélkül a 100-as érték átmenne
      freeShipping({ application_method: method({ type: "fixed", value: 100 }) }),
      freeShipping({ is_automatic: true }),
      freeShipping({ code: undefined }),
      freeShipping({ code: "  " }),
      freeShipping({ type: "buyget" }),
    ]) {
      const { res, next } = call(body, refuseShippingDiscountExceptCoupon)
      expect(res.statusCode).toBe(400)
      expect(res.sent).toEqual({ type: "invalid_data", message: SHIPPING_DISCOUNT_REFUSAL })
      expect(next).not.toHaveBeenCalled()
    }
  })

  it("keeps the product discount path of the create route, and the update route strict even for the coupon shape", () => {
    const product = call(
      { code: "TIZ", application_method: { type: "percentage", value: 10, target_type: "order" } },
      refuseShippingDiscountExceptCoupon
    )
    expect(product.next).toHaveBeenCalledTimes(1)
    const update = call(freeShipping(), refuseShippingDiscount)
    expect(update.res.statusCode).toBe(400)
    expect(update.next).not.toHaveBeenCalled()
  })

  it("isFreeShippingCoupon does not throw on odd bodies", () => {
    for (const body of [undefined, null, "x", 5, [], { application_method: [] }]) {
      expect(isFreeShippingCoupon(body)).toBe(false)
    }
  })
})
