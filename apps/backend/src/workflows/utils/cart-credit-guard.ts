import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { LOYALTY_MODULE } from "../../modules/loyalty"
import type LoyaltyModuleService from "../../modules/loyalty/service"
import { GIFT_CARD_MIXED_CART_MESSAGE, giftCardCredits, type CreditLineRow } from "./gift-card-credit"
import { redeemReference } from "./loyalty/ledger-rules"
import {
  LOYALTY_MIXED_CART_MESSAGE,
  LOYALTY_NO_BALANCE_MESSAGE,
  loyaltyCredits,
  loyaltyRefused,
  pointsOfCredit,
} from "./loyalty/loyalty-credit"
import { resolveCartShippingClass } from "./resolve-cart-shipping-class"

type Container = { resolve: <T = any>(key: string) => T }
type CartRow = {
  credit_lines?: CreditLineRow[] | null
  items?: { id?: string | null; variant_id?: string | null; requires_shipping?: boolean | null }[] | null
}

/** The storefront finds the code in the message (Medusa's error answer carries no code of ours) and writes its own sentence. */
export const GIFT_CARD_MIXED_CART_CODE = "gift_card_mixed_cart"
export const LOYALTY_MIXED_CART_CODE = "loyalty_mixed_cart"

const creditsOf = async (scope: Container, cartId: string): Promise<CartRow | undefined> => {
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "cart",
    fields: ["id", "credit_lines.*", "items.id", "items.variant_id", "items.requires_shipping"],
    filters: { id: cartId },
  })
  return data[0] as CartRow | undefined
}

/**
 * A CART THAT BECOMES TWO ORDERS IS NOT PAID WITH A GIFT CARD OR POINTS (card 495c0007, dfb79916): the credit is one line, and the split
 * would leave it on one of the two. The routes that put them on a cart refuse a mixed one; this refuses the cart that became mixed
 * afterwards, BEFORE it is split: at the placing and at the start of a card payment, which splits too.
 */
export async function refuseCreditOnMixedCart(scope: Container, cartId: string): Promise<void> {
  const cart = await creditsOf(scope, cartId)
  const gift = giftCardCredits(cart?.credit_lines).length > 0
  if (!cart || (!gift && !loyaltyCredits(cart.credit_lines).length)) return
  if (!(await resolveCartShippingClass(cart, scope)).split_line_ids.length) return
  throw new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    gift
      ? `${GIFT_CARD_MIXED_CART_CODE}: ${GIFT_CARD_MIXED_CART_MESSAGE}`
      : `${LOYALTY_MIXED_CART_CODE}: ${LOYALTY_MIXED_CART_MESSAGE}`,
  )
}

/**
 * THE POINTS ARE STILL THERE, asked before the bank card is held: they leave the ledger only when the order is placed, so the customer may
 * have spent them from another cart since. Without this the placing refuses after the hold, the hold is given back, and the next press
 * begins again. The placing checks again under the customer's lock; this one only spares the hold. A cart whose points were already taken
 * (a placing that stopped half way) has nothing left to check.
 */
export async function refusePointsWithoutBalance(scope: Container, cartId: string): Promise<void> {
  const line = loyaltyCredits((await creditsOf(scope, cartId))?.credit_lines)[0]
  if (!line?.reference_id) return
  const ledger = scope.resolve<LoyaltyModuleService>(LOYALTY_MODULE)
  // the balance first: a placing of this cart that ends between the two reads is then seen by the second
  if ((await ledger.balanceOf(line.reference_id)) >= pointsOfCredit(line)) return
  const taken = await ledger.listLoyaltyEntries({ customer_id: line.reference_id, reference: redeemReference(cartId) }, { take: 1 })
  if (!taken.length)
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, loyaltyRefused(LOYALTY_NO_BALANCE_MESSAGE))
}
