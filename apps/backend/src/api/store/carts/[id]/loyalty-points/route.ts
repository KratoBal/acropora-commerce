import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createCartCreditLinesWorkflow,
  deleteCartCreditLinesWorkflow,
  refreshCartItemsWorkflow,
  refreshPaymentCollectionForCartWorkflow,
} from "@medusajs/medusa/core-flows"

import { LOYALTY_MODULE } from "../../../../../modules/loyalty"
import type LoyaltyModuleService from "../../../../../modules/loyalty/service"
import { amountOf, giftCardCredits, type CreditLineRow } from "../../../../../workflows/utils/gift-card-credit"
import {
  LOYALTY_CREDIT_REFERENCE,
  LOYALTY_FOREIGN_CART_MESSAGE,
  LOYALTY_LOGIN_MESSAGE,
  LOYALTY_MIXED_CART_MESSAGE,
  LOYALTY_OFF_MESSAGE,
  LOYALTY_WITH_GIFT_CARD_MESSAGE,
  loyaltyCredits,
  loyaltyUnderMinimumMessage,
  maxPoints,
  pointsOfCredit,
  type LoyaltySettings,
} from "../../../../../workflows/utils/loyalty/loyalty-credit"
import { loadWebLoyaltySettings } from "../../../../../workflows/utils/loyalty/loyalty-settings"
import { resolveCartShippingClass } from "../../../../../workflows/utils/resolve-cart-shipping-class"
import type { StorePostCartLoyaltyPointsType } from "./validators"
import {
  cartHasGiftCardPurchase,
  GIFT_CARD_PURCHASE_NO_CREDIT_MESSAGE,
} from "../../../../../workflows/utils/gift-card-purchase"

type CartRow = {
  id: string
  customer_id?: string | null
  completed_at?: string | Date | null
  total?: unknown
  credit_line_total?: unknown
  credit_lines?: CreditLineRow[] | null
  items?:
    | { id?: string | null; variant_id?: string | null; requires_shipping?: boolean | null; metadata?: Record<string, unknown> | null }[]
    | null
}

const CART_FIELDS = [
  "id",
  "customer_id",
  "completed_at",
  "total",
  "credit_line_total",
  "credit_lines.*",
  "items.id",
  "items.variant_id",
  "items.requires_shipping",
  "items.metadata",
]

async function loadCart(scope: AuthenticatedMedusaRequest["scope"], id: string): Promise<CartRow | null> {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "cart", fields: CART_FIELDS, filters: { id } })
  return (data[0] as CartRow | undefined) ?? null
}

/**
 * WHY THE POINTS CANNOT BE USED ON THIS CART NOW, or null. The same conditions the POST refuses with, so the checkout can say it instead of
 * offering a button that fails. When more than one holds, the one the customer can do the least about comes first.
 */
export type LoyaltyBlocked = "gift_card_purchase" | "min_points" | "mixed_cart" | "gift_card" | "min_order"
async function blockedBy(
  scope: AuthenticatedMedusaRequest["scope"],
  cart: CartRow,
  { before, balance, settings }: { before: number; balance: number; settings: LoyaltySettings },
): Promise<LoyaltyBlocked | null> {
  if (cartHasGiftCardPurchase(cart.items)) return "gift_card_purchase"
  if (balance < settings.minPoints) return "min_points"
  if ((await resolveCartShippingClass(cart, scope)).split_line_ids.length) return "mixed_cart"
  if (giftCardCredits(cart.credit_lines).length) return "gift_card"
  // the last one also covers a share of the total that rounds below the minimum points
  return maxPoints({ beforeCredits: before, balance, settings }) < 1 ? "min_order" : null
}

/** What the customer sees: the applied points and amount, the cart's total, the limits the cart is measured against, and what stands in the way. */
async function answer(scope: AuthenticatedMedusaRequest["scope"], cart: CartRow, customerId: string) {
  const settings = (await loadWebLoyaltySettings(scope)).settings
  const credit = loyaltyCredits(cart.credit_lines)[0]
  const balance = await scope.resolve<LoyaltyModuleService>(LOYALTY_MODULE).balanceOf(customerId)
  const before = amountOf(cart.total) + amountOf(cart.credit_line_total)
  const blocked = await blockedBy(scope, cart, { before, balance, settings })
  return {
    loyalty: {
      enabled: settings.enabled,
      applied_points: credit ? pointsOfCredit(credit) : 0,
      applied_amount: credit ? amountOf(credit.amount) : 0,
      balance,
      max_points: blocked ? 0 : maxPoints({ beforeCredits: before, balance, settings }),
      blocked,
      missing_to_min_order: Math.max(0, settings.minOrder - before),
      min_points: settings.minPoints,
      min_order: settings.minOrder,
      point_value: settings.value,
    },
    total: amountOf(cart.total),
  }
}

/**
 * THE PAYMENT COLLECTION FIRST, THEN THE WHOLE CART, as on the gift card's route (card 0a1b0ee6): the first drops a cash on delivery session
 * whose amount no longer fits, and the cart's own hook then takes off its fee. The other way round, or with the first alone, the fee stays,
 * the points pay it, and the first placing stops because the total moved.
 */
async function refreshCart(scope: AuthenticatedMedusaRequest["scope"], cartId: string) {
  await refreshPaymentCollectionForCartWorkflow(scope).run({ input: { cart_id: cartId } })
  await refreshCartItemsWorkflow(scope).run({ input: { cart_id: cartId } })
}

type Refusal = { status: number; body: { code: string; message: string } }

/** The checks every verb shares: the switch (not when the points only come OFF), the customer, the cart is theirs and still open. */
async function guard(
  req: AuthenticatedMedusaRequest,
  { takingOff = false } = {},
): Promise<{ cart: CartRow; customerId: string } | Refusal> {
  if (!takingOff && !(await loadWebLoyaltySettings(req.scope)).settings.enabled) return { status: 409, body: { code: "loyalty_off", message: LOYALTY_OFF_MESSAGE } }
  const customerId = req.auth_context?.actor_id
  if (!customerId) return { status: 401, body: { code: "unauthorized", message: LOYALTY_LOGIN_MESSAGE } }
  const cart = await loadCart(req.scope, req.params.id)
  // a cart of another customer answers like a missing one: the id is scriptable, its existence is not for sale
  if (!cart || cart.customer_id !== customerId)
    return { status: 404, body: { code: "not_found", message: LOYALTY_FOREIGN_CART_MESSAGE } }
  if (cart.completed_at)
    return { status: 409, body: { code: "cart_completed", message: "Ebből a kosárból már rendelés lett." } }
  return { cart, customerId }
}

const refusal = (value: unknown): value is Refusal => typeof (value as Refusal)?.status === "number"

/**
 * GET /store/carts/:id/loyalty-points: what the customer's points can do for this cart (the balance, the most the cart
 * takes, the minimums, what is applied). The checkout reads it to show the choice.
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const g = await guard(req)
  if (refusal(g)) {
    res.status(g.status).json(g.body)
    return
  }
  res.json(await answer(req.scope, g.cart, g.customerId))
}

/**
 * POST /store/carts/:id/loyalty-points {points?}: pays the cart, up to what it takes, with the signed-in customer's
 * points (card dfb79916). The ledger is NOT touched here: only when the cart is completed (the complete-cart hook), so an
 * abandoned cart costs the customer nothing. One points credit per cart: a new request replaces the earlier one. No
 * `points` means as many as the cart takes; more than the cart takes is lowered to that, fewer than the minimum is
 * refused.
 *
 * 401 not signed in; 404 not the customer's cart; 409 switched off, already ordered, mixed cart (as the gift card),
 * a gift card on the cart, under the order minimum, no usable balance.
 */
export const POST = async (req: AuthenticatedMedusaRequest<StorePostCartLoyaltyPointsType>, res: MedusaResponse) => {
  const g = await guard(req)
  if (refusal(g)) {
    res.status(g.status).json(g.body)
    return
  }
  const { cart, customerId } = g
  const settings = (await loadWebLoyaltySettings(req.scope)).settings

  // fc2b3d19: a gift card is bought by card only, never with points
  if (cartHasGiftCardPurchase(cart.items)) {
    res.status(409).json({ code: "gift_card_purchase_no_credit", message: GIFT_CARD_PURCHASE_NO_CREDIT_MESSAGE })
    return
  }
  const { split_line_ids } = await resolveCartShippingClass(cart, req.scope)
  if (split_line_ids.length) {
    res.status(409).json({ code: "loyalty_mixed_cart", message: LOYALTY_MIXED_CART_MESSAGE })
    return
  }
  if (giftCardCredits(cart.credit_lines).length) {
    res.status(409).json({ code: "loyalty_with_gift_card", message: LOYALTY_WITH_GIFT_CARD_MESSAGE })
    return
  }

  // the total before any credit: Medusa's total has the credits taken off already
  const before = amountOf(cart.total) + amountOf(cart.credit_line_total)
  const balance = await req.scope.resolve<LoyaltyModuleService>(LOYALTY_MODULE).balanceOf(customerId)
  const most = maxPoints({ beforeCredits: before, balance, settings })
  if (most < 1) {
    res.status(409).json({
      code: before < settings.minOrder || balance >= settings.minPoints ? "loyalty_under_minimum" : "loyalty_no_balance",
      message:
        before < settings.minOrder || balance >= settings.minPoints
          ? loyaltyUnderMinimumMessage(settings)
          : "Nincs beváltható hűségpontod.",
    })
    return
  }
  const points = Math.min(req.validatedBody.points ?? most, most)
  if (points < settings.minPoints) {
    res.status(400).json({ code: "loyalty_under_minimum", message: loyaltyUnderMinimumMessage(settings) })
    return
  }

  const ids = loyaltyCredits(cart.credit_lines).map((line) => line.id)
  if (ids.length) await deleteCartCreditLinesWorkflow(req.scope).run({ input: { id: ids } })
  await createCartCreditLinesWorkflow(req.scope).run({
    input: [
      {
        cart_id: cart.id,
        amount: points * settings.value,
        reference: LOYALTY_CREDIT_REFERENCE,
        reference_id: customerId,
        metadata: { points, cart_id: cart.id },
      },
    ],
  })
  await refreshCart(req.scope, cart.id)
  res.json(await answer(req.scope, (await loadCart(req.scope, cart.id))!, customerId))
}

/**
 * DELETE /store/carts/:id/loyalty-points: takes the points off the cart; nothing was taken from the ledger yet. It works while the
 * redemption is off too: the completion refuses such a cart, so the customer must be able to get out of it.
 *
 * IT DOES NOT GIVE BACK A REDEMPTION, on purpose, for the gift card's reason (barracuda, #818 v3): `completed_at` is
 * still empty while a completion runs, so a DELETE in the middle of one would void a redemption whose order is still
 * made with the credit it loaded. A completion that took the points and died before its compensation is a rare stop; its
 * redemption stays, keyed by the cart, for a reconciliation by hand.
 */
export const DELETE = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const g = await guard(req, { takingOff: true })
  if (refusal(g)) {
    res.status(g.status).json(g.body)
    return
  }
  const ids = loyaltyCredits(g.cart.credit_lines).map((line) => line.id)
  if (ids.length) await deleteCartCreditLinesWorkflow(req.scope).run({ input: { id: ids } })
  await refreshCart(req.scope, g.cart.id)
  res.json(await answer(req.scope, (await loadCart(req.scope, g.cart.id))!, g.customerId))
}
