import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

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
 * before. The update route is guarded by `refuseShippingDiscountOnUpdate`
 * (barracuda's review of #977): the Medusa update is PARTIAL, so a body with
 * no `target_type` of its own (`{ application_method: { value: 50 } }`,
 * `{ is_automatic: true }`) would slip through a guard that only reads the
 * body, and now that a shipping promotion can exist it would turn the coupon
 * into a partial or an automatic one. The guard reads the promotion's EXISTING
 * target and, for a shipping promotion, refuses any change to what it is
 * (`application_method`, `is_automatic`, `type`, `code`); the status, the
 * campaign (validity) and the limit stay editable. The target-rule batch route
 * (`/admin/promotions/:id/target-rules/batch`) only writes the rules, never the
 * target or the value, so the coupon's shape cannot change there.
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

export const SHIPPING_COUPON_LOCKED =
  "Az ingyenes szállítású kupon célja, értéke, típusa és kódja nem módosítható: csak a státusza, az érvényessége és a korlátja."

/**
 * What makes a shipping promotion what it is: a body that touches one of these changes it. A new Medusa update field that can change
 * a promotion's shape must be added here, or the update guard lets it through.
 */
const SHIPPING_COUPON_LOCKED_KEYS = [
  "application_method",
  "is_automatic",
  "type",
  "code",
] as const

type PromotionQuery = {
  graph: (args: Record<string, unknown>) => Promise<{
    data: Array<{ application_method?: { target_type?: unknown } | null }>
  }>
}

/**
 * The update route: refuses a body that names the shipping target itself (as
 * before), and refuses a change to what an EXISTING shipping promotion is. The
 * lookup runs only when the body touches one of the locked keys, so a status
 * switch (what the OS writes) costs no query. A failed lookup fails closed.
 */
export const refuseShippingDiscountOnUpdate = async (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) => {
  try {
    const body = req.body as Record<string, unknown> | undefined
    const method = body?.application_method
    const target =
      method && typeof method === "object" && !Array.isArray(method)
        ? (method as { target_type?: unknown }).target_type
        : undefined
    if (target === "shipping_methods") {
      refuse(res)
      return
    }
    const id = (req.params as { id?: string } | undefined)?.id
    if (!id || !body || typeof body !== "object" || Array.isArray(body)) {
      next()
      return
    }
    if (!SHIPPING_COUPON_LOCKED_KEYS.some((key) => key in body)) {
      next()
      return
    }
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY) as PromotionQuery
    const { data } = await query.graph({
      entity: "promotion",
      fields: ["id", "application_method.target_type"],
      filters: { id },
    })
    if (data[0]?.application_method?.target_type === "shipping_methods") {
      res.status(400).json({ type: "invalid_data", message: SHIPPING_COUPON_LOCKED })
      return
    }
    next()
  } catch (error) {
    next(error)
  }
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
