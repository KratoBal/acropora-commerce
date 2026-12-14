import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createCartCreditLinesWorkflow,
  deleteCartCreditLinesWorkflow,
  refreshCartItemsWorkflow,
  refreshPaymentCollectionForCartWorkflow,
} from "@medusajs/medusa/core-flows"

import { GIFT_CARD_MODULE } from "../../../../../modules/gift-card"
import type GiftCardModuleService from "../../../../../modules/gift-card/service"
import {
  amountOf,
  GIFT_CARD_CREDIT_REFERENCE,
  GIFT_CARD_MIXED_CART_MESSAGE,
  GIFT_CARD_UNUSABLE_MESSAGE,
  giftCardCredits,
  usableGiftCardBalance,
  type CreditLineRow,
} from "../../../../../workflows/utils/gift-card-credit"
import { LOYALTY_WITH_GIFT_CARD_MESSAGE, loyaltyCredits } from "../../../../../workflows/utils/loyalty/loyalty-credit"
import { resolveCartShippingClass } from "../../../../../workflows/utils/resolve-cart-shipping-class"
import type { StorePostCartGiftCardType } from "./validators"
import {
  cartHasGiftCardPurchase,
  GIFT_CARD_PURCHASE_NO_CREDIT_MESSAGE,
} from "../../../../../workflows/utils/gift-card-purchase"

/**
 * THE CODES OF THE ROUTE'S 4xx ANSWERS, every one of them (t-20261203-backend-4xx-kod): the storefront picks the customer's sentence
 * from its dictionary by the code, in the customer's language; the Hungarian `message` stays for the logs. The three that carried a
 * code before keep it (`gift_card_mixed_cart`, `gift_card_with_loyalty`, `gift_card_unusable`, `gift_card_nothing_to_pay`).
 */
const GIFT_CARD_CART_NOT_FOUND = "cart_not_found"
const GIFT_CARD_CART_ORDERED = "cart_already_ordered"

type CartRow = {
  id: string
  completed_at?: string | Date | null
  currency_code?: string | null
  total?: unknown
  credit_line_total?: unknown
  credit_lines?: CreditLineRow[] | null
  items?:
    | { id?: string | null; variant_id?: string | null; requires_shipping?: boolean | null; metadata?: Record<string, unknown> | null }[]
    | null
}

const CART_FIELDS = [
  "id",
  "completed_at",
  "currency_code",
  "total",
  "credit_line_total",
  "credit_lines.*",
  "items.id",
  "items.variant_id",
  "items.requires_shipping",
  "items.metadata",
]

async function loadCart(scope: MedusaRequest["scope"], id: string): Promise<CartRow | null> {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "cart", fields: CART_FIELDS, filters: { id } })
  return (data[0] as CartRow | undefined) ?? null
}

/** What the customer sees of the applied card: never the code, only its last four characters and the amount. */
const answer = (cart: CartRow) => {
  const credit = giftCardCredits(cart.credit_lines)[0]
  return {
    gift_card: credit
      ? {
          code_last4: (credit.metadata?.code_last4 as string | undefined) ?? null,
          amount: amountOf(credit.amount),
        }
      : null,
    total: amountOf(cart.total),
  }
}

/**
 * THE PAYMENT COLLECTION FIRST, THEN THE WHOLE CART REFRESH (card 0a1b0ee6). A card put on a cart that pays cash on delivery changes
 * its total, so the cash-on-delivery session no longer fits, and the fee no longer owed must come off. The cart hooks run INSIDE the
 * cart refresh, BEFORE its own payment-collection refresh, which is the step that drops a session whose amount no longer matches. With
 * the cart refresh alone (#1046), the hook still saw the session and kept the fee: measured on the test shop after #1046 (2026-12-14,
 * C3 still carried the 450 Ft fee, paid by the card, until the next cart operation). So the payment collection is refreshed first (the
 * stale session goes), then the cart (the hook takes the fee off and fits the credit, and refreshes the collection again).
 */
async function refreshCart(scope: MedusaRequest["scope"], cartId: string) {
  await refreshPaymentCollectionForCartWorkflow(scope).run({ input: { cart_id: cartId } })
  await refreshCartItemsWorkflow(scope).run({ input: { cart_id: cartId } })
}

async function removeGiftCardCredits(scope: MedusaRequest["scope"], cart: CartRow) {
  const ids = giftCardCredits(cart.credit_lines).map((line) => line.id)
  if (ids.length) await deleteCartCreditLinesWorkflow(scope).run({ input: { id: ids } })
}

/**
 * POST /store/carts/:id/gift-card {code}: pays the cart, up to its total, with a gift card (card 495c0007). The
 * balance is NOT taken here: only when the cart is completed (the complete-cart hook), so an abandoned cart costs the
 * card nothing. One card per cart: a new code replaces the earlier one.
 *
 * 400 the code cannot pay (one message for every reason, so the answer does not tell a guessed code from a spent
 * one); 404 no cart; 409 already ordered, a mixed cart (acrobot 56682: not in this first version), or nothing to pay.
 */
export const POST = async (req: MedusaRequest<StorePostCartGiftCardType>, res: MedusaResponse) => {
  const cart = await loadCart(req.scope, req.params.id)
  if (!cart) {
    res.status(404).json({ code: GIFT_CARD_CART_NOT_FOUND, message: "Nincs ilyen kosár." })
    return
  }
  if (cart.completed_at) {
    res.status(409).json({ code: GIFT_CARD_CART_ORDERED, message: "Ebből a kosárból már rendelés lett." })
    return
  }
  // fc2b3d19: a gift card is bought by card only, never with another gift card
  if (cartHasGiftCardPurchase(cart.items)) {
    res.status(409).json({ code: "gift_card_purchase_no_credit", message: GIFT_CARD_PURCHASE_NO_CREDIT_MESSAGE })
    return
  }
  const { split_line_ids } = await resolveCartShippingClass(cart, req.scope)
  if (split_line_ids.length) {
    res.status(409).json({ code: "gift_card_mixed_cart", message: GIFT_CARD_MIXED_CART_MESSAGE })
    return
  }

  // points and a gift card do not share a cart (card dfb79916): two credit lines would each cap against the whole total
  if (loyaltyCredits(cart.credit_lines).length) {
    res.status(409).json({ code: "gift_card_with_loyalty", message: LOYALTY_WITH_GIFT_CARD_MESSAGE })
    return
  }

  const giftCards = req.scope.resolve<GiftCardModuleService>(GIFT_CARD_MODULE)
  const card = await giftCards.retrieveGiftCardByCode(req.validatedBody.code)
  const balance = usableGiftCardBalance(card, cart.currency_code)
  if (!card || balance === null) {
    res.status(400).json({ code: "gift_card_unusable", message: GIFT_CARD_UNUSABLE_MESSAGE })
    return
  }

  // the total before any credit: Medusa's total has the credits taken off already
  const before = amountOf(cart.total) + amountOf(cart.credit_line_total)
  const amount = Math.min(balance, Math.floor(before))
  if (amount < 1) {
    res.status(409).json({ code: "gift_card_nothing_to_pay", message: "A kosárban nincs fizetendő összeg." })
    return
  }

  await removeGiftCardCredits(req.scope, cart)
  await createCartCreditLinesWorkflow(req.scope).run({
    input: [
      {
        cart_id: cart.id,
        amount,
        reference: GIFT_CARD_CREDIT_REFERENCE,
        reference_id: card.id,
        metadata: { code_last4: card.code_last4, cart_id: cart.id },
      },
    ],
  })
  await refreshCart(req.scope, cart.id)
  res.json(answer((await loadCart(req.scope, cart.id))!))
}

/**
 * DELETE /store/carts/:id/gift-card: takes the gift card off the cart; nothing was taken from the card yet.
 *
 * IT DOES NOT GIVE BACK A REDEMPTION, on purpose (barracuda, #818 v3): `completed_at` is still empty while a completion
 * runs, so a DELETE in the middle of one (after the hook took the share, before the order exists) would void it while
 * the order is still made with the credit it loaded: money made, and the cart id is the customer's, so scriptable. A
 * completion that took the share and died before its compensation is a rare stop; its redemption stays, keyed by the
 * cart and named in the ledger, for a reconciliation by hand.
 */
export const DELETE = async (req: MedusaRequest, res: MedusaResponse) => {
  const cart = await loadCart(req.scope, req.params.id)
  if (!cart) {
    res.status(404).json({ code: GIFT_CARD_CART_NOT_FOUND, message: "Nincs ilyen kosár." })
    return
  }
  if (cart.completed_at) {
    res.status(409).json({ code: GIFT_CARD_CART_ORDERED, message: "Ebből a kosárból már rendelés lett." })
    return
  }
  await removeGiftCardCredits(req.scope, cart)
  await refreshCart(req.scope, cart.id)
  res.json(answer((await loadCart(req.scope, cart.id))!))
}
