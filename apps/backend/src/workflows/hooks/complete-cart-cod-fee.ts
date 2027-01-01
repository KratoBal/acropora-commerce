import { MedusaError } from "@medusajs/framework/utils"
import { StepResponse } from "@medusajs/framework/workflows-sdk"
import { completeCartWorkflow } from "@medusajs/medusa/core-flows"

import { guardAszf } from "../utils/aszf-guard"
import { DELIVERY_PHONE_MISSING_MESSAGE, refusesDeliveryPhone } from "../utils/delivery-phone"
import { assertCartNotMixed } from "../utils/assert-cart-not-mixed"
import { assertPaymentAllowedForCart } from "../utils/assert-payment-allowed"
import { assertProductsInStock } from "../utils/sold-lines-of-cart"
import { assertCartPointsFitLocker } from "../utils/locker-rule"
import { assertCardShare } from "../utils/assert-card-share"
import { assertNoForeignHold } from "../utils/cart-hold"
import { assertCartHasNoCouponWithPersonalDiscount } from "../utils/personal-discount-coupon"
import { assertCashOnDeliveryFeeMatchesPayment } from "../utils/cod-fee-reconciliation"
import {
  redeemCartGiftCard,
  voidCartGiftCardRedemption,
  type CartGiftCardRedemption,
} from "../utils/redeem-cart-gift-card"
import {
  redeemCartLoyalty,
  voidCartLoyaltyRedemption,
  type CartLoyaltyRedemption,
} from "../utils/redeem-cart-loyalty"
import { resolveCartPaymentContext } from "../utils/resolve-cart-payment-context"
import { assertGiftCardCartPlaceable } from "../utils/gift-card-purchase-guards"

/**
 * Refuses to turn a cart into an order while its fee lines disagree with its
 * payment method.
 *
 * This is the one place in the flow that throws, and it is the last one where
 * throwing is still free. Up to here a mismatch is a cart the customer is
 * still holding, and the store endpoint repairs it. Past here it is an order:
 * a missing fee is revenue that was never invoiced, and a fee that is no
 * longer due is an overcharge on a document the customer keeps.
 *
 * The hook validates and does not touch the cart. Medusa is explicit that line
 * items and totals must not be mutated in this hook, and the payment session
 * has already been chosen against a total by the time it runs, so silently
 * changing that total here would authorize a different amount than the one the
 * customer approved.
 */
completeCartWorkflow.hooks.validate(async ({ cart }, { container }) => {
  // The ÁSZF net under EVERY way of placing an order (audit A4): the stock
  // `/complete` route, both halves of `complete-split`, anything later. The
  // card path keeps its exception (aszf-guard.ts): its record was required
  // when the session was made.
  const aszf = guardAszf(
    {
      metadata: (cart?.metadata as Record<string, unknown> | null | undefined) ?? null,
      sessions: (cart?.payment_collection?.payment_sessions ?? [])
        .filter(Boolean)
        .map((session) => ({
          provider_id: session?.provider_id ?? null,
          status: session?.status ?? null,
        })),
    },
    "place_order"
  )
  if (aszf.action === "refuse") {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, aszf.message)
  }

  // A workflow hook takes one handler, so the P4-2 check lives here too: a
  // mixed cart is completed as two orders, never as one.
  await assertCartNotMixed(cart, container)
  // 1451a856: two lines of one product must not add up to more than the stock (Medusa checks line by line)
  await assertProductsInStock(container, cart.id)
  // fc2b3d19: a gift-card cart holds nothing else and is paid by card only (no gift card, no points)
  await assertGiftCardCartPlaceable(cart.id, container)
  // a coupon put on before the customer logged in reaches the cart without a code change: the own discount stops it here (20713f62)
  await assertCartHasNoCouponWithPersonalDiscount(container as never, cart.id)
  // a82ed229: an item that does not fit a parcel locker never completes on one
  await assertCartPointsFitLocker(cart as never, container)
  // And the P4-3c one: a card payment covers exactly this cart, or this cart
  // and its split pair together.
  await assertCardShare(cart.id, container)
  // V2.3 (card 52024fc0): a unique piece another cart holds is not ordered here,
  // checked over both halves of a mixed cart.
  await assertNoForeignHold(container, {
    id: cart.id,
    metadata: (cart?.metadata as Record<string, unknown> | null | undefined) ?? null,
  })

  const context = await resolveCartPaymentContext(cart, container)

  // d31a66a3, slice 0: the shipping x payment table applies where the order is placed, not only in the offer (the same hook for the stock
  // `/complete`, both halves of `complete-split` and anything later); see `assert-payment-allowed.ts`
  await assertPaymentAllowedForCart(cart as never, context, container)

  assertCashOnDeliveryFeeMatchesPayment({
    dueHuf: context.cash_on_delivery_fee,
    items: cart?.items,
  })

  // card 125456f5: a carrier method needs a phone number, under every way of placing (the card path excepted, `delivery-phone.ts`); after the cart rules, so their own sentences come first
  const sessions = (cart?.payment_collection?.payment_sessions ?? []).filter(Boolean) as { provider_id: string | null }[]
  if (refusesDeliveryPhone({ ...(cart as object), sessions } as never, "place_order")) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, DELIVERY_PHONE_MISSING_MESSAGE)
  }

  // LAST, after every check that can still refuse for free (card 495c0007, dfb79916): the gift card's share comes off the
  // card, or the points off the ledger. If a later step of the completion fails, the compensation below gives them back,
  // so a retry can take them again. The points go first (they also refuse a cart that carries both); if the gift card
  // then refuses, the points just taken are given back here, because a handler that throws has no compensation of its own.
  const loyalty = await redeemCartLoyalty(cart as never, container as never)
  let gift: CartGiftCardRedemption | undefined
  try {
    gift = await redeemCartGiftCard(cart as never, container as never)
  } catch (error) {
    await voidCartLoyaltyRedemption(loyalty, container as never)
    throw error
  }
  return new StepResponse(undefined, { gift, loyalty } as CompletionRedemptions)
},
async (redemptions: CompletionRedemptions | undefined, { container }) => {
  await voidCartGiftCardRedemption(redemptions?.gift, container as never)
  await voidCartLoyaltyRedemption(redemptions?.loyalty, container as never)
})

/** What the completion took, for the compensation: the gift card's share and the points. */
type CompletionRedemptions = { gift: CartGiftCardRedemption | undefined; loyalty: CartLoyaltyRedemption }
