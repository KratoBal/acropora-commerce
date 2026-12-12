import middlewares from "../middlewares"
import {
  SHIPPING_COUPON_LOCKED,
  SHIPPING_DISCOUNT_REFUSAL,
  isFreeShippingCoupon,
  refuseShippingDiscount,
  refuseShippingDiscountExceptCoupon,
  refuseShippingDiscountOnUpdate,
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
    expect(guardsOf("/admin/promotions")).not.toContain(refuseShippingDiscountOnUpdate)
    expect(guardsOf("/admin/promotions/:id")).toContain(refuseShippingDiscountOnUpdate)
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

  it("keeps the product discount path of the create route, and the strict body guard strict even for the coupon shape", () => {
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

/**
 * AN EXISTING FREE-SHIPPING COUPON CANNOT BE CHANGED INTO ANOTHER PROMOTION (barracuda's review of #977). The Medusa update is
 * partial: a body with no target of its own passed the body-only guard, and with a shipping promotion now existing it would have
 * made the coupon a partial, a fixed or an automatic (code-less, every cart) shipping discount. What must fail: any of those
 * bodies gets through on a shipping promotion; the status switch (what the OS writes) or the validity is refused; the lookup is
 * made for a status-only body; a product promotion is held up; a failed lookup lets the change through.
 */
const updateCall = async (
  body: unknown,
  existingTarget: string | null | "missing" | "boom"
) => {
  const graph = jest.fn(async () => {
    if (existingTarget === "boom") throw new Error("query down")
    return {
      data:
        existingTarget === "missing"
          ? []
          : [{ id: "promo_1", application_method: existingTarget === null ? null : { target_type: existingTarget } }],
    }
  })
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
  await refuseShippingDiscountOnUpdate(
    { body, params: { id: "promo_1" }, scope: { resolve: () => ({ graph }) } } as never,
    res as never,
    next
  )
  return { res, next, graph }
}

describe("an existing free-shipping coupon keeps what it is", () => {
  it("refuses a body that changes the value, the type, the automatic flag, the code or the target", async () => {
    for (const body of [
      { application_method: { value: 50 } },
      { application_method: { type: "fixed", value: 990 } },
      { is_automatic: true },
      { type: "buyget" },
      { code: "MASIK" },
      { application_method: { target_type: "order" } },
    ]) {
      const { res, next } = await updateCall(body, "shipping_methods")
      expect(res.statusCode).toBe(400)
      expect(res.sent).toEqual({ type: "invalid_data", message: SHIPPING_COUPON_LOCKED })
      expect(next).not.toHaveBeenCalled()
    }
  })

  it("lets the status, the campaign and the limit through, without a lookup for a status-only body", async () => {
    const status = await updateCall({ status: "inactive" }, "shipping_methods")
    expect(status.next).toHaveBeenCalledTimes(1)
    expect(status.res.statusCode).toBe(0)
    expect(status.graph).not.toHaveBeenCalled()
    for (const body of [{ campaign_id: "camp_1" }, { limit: 50 }]) {
      const { next } = await updateCall(body, "shipping_methods")
      expect(next).toHaveBeenCalledTimes(1)
    }
  })

  it("holds back a body that names the shipping target itself, without a lookup", async () => {
    const { res, graph } = await updateCall({ application_method: { target_type: "shipping_methods" } }, "order")
    expect(res.statusCode).toBe(400)
    expect(res.sent).toEqual({ type: "invalid_data", message: SHIPPING_DISCOUNT_REFUSAL })
    expect(graph).not.toHaveBeenCalled()
  })

  it("does not hold up a product promotion, or one that does not exist (Medusa answers that itself)", async () => {
    for (const existing of ["order", "items", null, "missing"] as const) {
      const { next, res } = await updateCall({ application_method: { value: 20 } }, existing)
      expect(next).toHaveBeenCalledTimes(1)
      expect(next).toHaveBeenCalledWith()
      expect(res.statusCode).toBe(0)
    }
  })

  it("fails closed: a lookup that breaks hands the error on, it does not let the change through", async () => {
    const { next, res } = await updateCall({ is_automatic: true }, "boom")
    expect(next).toHaveBeenCalledTimes(1)
    expect((next.mock.calls[0] as unknown[])[0]).toBeInstanceOf(Error)
    expect(res.statusCode).toBe(0)
  })
})
