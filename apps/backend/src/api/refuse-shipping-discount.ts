import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

/**
 * NO DISCOUNT ON SHIPPING (card 790da0cd; Balázs, 2026-10-06 16:44:50 UTC:
 * „Szazalekos kupon es minden egyeb kedvezmeny: csak a termekek arabol
 * vonodhat. Szallitasbol nem.”).
 *
 * Medusa 2.20.1 spreads an `order` or `items` promotion over the line items
 * only; the shipping is reached by a `shipping_methods` target alone
 * (promotion-module `computeActions`). So refusing that target where a
 * promotion is created or changed (`POST /admin/promotions`,
 * `POST /admin/promotions/:id`) is enough for the shipping side. The fee lines
 * are kept out on their own (`is_discountable: false`, cod-fee-line-item).
 *
 * Measured on the test shop before this went in (acrobot 27151): no promotion
 * there had the shipping target, so nothing already stored needs undoing.
 *
 * NOT FOR LOYALTY POINTS: Balázs said those may pay for shipping too. Point
 * redemption does not exist yet; when it is built it must not go through a
 * promotion this guard refuses (written on the card).
 *
 * THE ONE EXCEPTION, A FREE-SHIPPING COUPON (card 2cc0fb18; Balázs, 2026-12-12
 * 17:28 UTC, OS thread: „csinaljatok meg a szallitasra is”): a coupon may give
 * FREE shipping, optionally for some shipping options only, so the YouTube
 * members' UNAS coupon (free Foxpost) can move over. It overrides the 10-06
 * rule for coupons and for coupons only. `refuseShippingDiscountExceptCoupon`
 * (the create route) lets exactly that shape through: a code the customer
 * types (not automatic), the standard type, a 100 percent value on the
 * `shipping_methods` target. Anything else aimed at the shipping, a partial
 * discount, an automatic promotion, a promotion without a code, is refused as
 * before. The update route keeps the strict `refuseShippingDiscount`: the OS
 * only writes a status there, so changing what an existing promotion aims at
 * stays impossible.
 */
export const SHIPPING_DISCOUNT_REFUSAL =
  "Kedvezmény csak a termékek árából vonódhat, a szállítási díjból nem: a „shipping_methods” cél nem használható."

/** The one shipping-aimed shape that may be created: a typed code, standard type, 100 percent off the shipping. */
export const isFreeShippingCoupon = (body: unknown): boolean => {
  if (!body || typeof body !== "object" || Array.isArray(body)) return false
  const promotion = body as {
    code?: unknown
    is_automatic?: unknown
    type?: unknown
    application_method?: unknown
  }
  const method = promotion.application_method
  if (!method || typeof method !== "object" || Array.isArray(method)) return false
  const { target_type, type, value } = method as {
    target_type?: unknown
    type?: unknown
    value?: unknown
  }
  return (
    typeof promotion.code === "string" &&
    promotion.code.trim() !== "" &&
    promotion.is_automatic !== true &&
    (promotion.type === undefined || promotion.type === "standard") &&
    target_type === "shipping_methods" &&
    type === "percentage" &&
    Number(value) === 100
  )
}

const refuse = (res: MedusaResponse) =>
  res.status(400).json({ type: "invalid_data", message: SHIPPING_DISCOUNT_REFUSAL })

export const refuseShippingDiscount = (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) => {
  const method = (req.body as { application_method?: unknown } | undefined)
    ?.application_method
  const target =
    method && typeof method === "object" && !Array.isArray(method)
      ? (method as { target_type?: unknown }).target_type
      : undefined

  if (target === "shipping_methods") {
    refuse(res)
    return
  }

  next()
}

/** The create route: the strict guard, except a free-shipping coupon (card 2cc0fb18). */
export const refuseShippingDiscountExceptCoupon = (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) => {
  if (isFreeShippingCoupon(req.body)) {
    next()
    return
  }
  refuseShippingDiscount(req, res, next)
}
