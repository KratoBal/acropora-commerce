import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { giftCardCredits, type CreditLineRow } from "./gift-card-credit"
import {
  cartHasGiftCardPurchase,
  cartHasGoods,
  giftCardMixRefusal,
  GIFT_CARD_PURCHASE_MIXED_MESSAGE,
  GIFT_CARD_PURCHASE_NO_CREDIT_MESSAGE,
} from "./gift-card-purchase"
import { loyaltyCredits } from "./loyalty/loyalty-credit"

type Container = { resolve: (key: string) => any }
type CartLines = {
  items?: ({ variant_id?: string | null; metadata?: Record<string, unknown> | null } | null)[] | null
  credit_lines?: (CreditLineRow | null)[] | null
}

/** The cart's lines and credits, read by its id: a hook's cart object need not carry the line metadata. */
export const loadGiftCardCartFacts = async (cartId: string, container: Container): Promise<CartLines | null> => {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "cart",
    filters: { id: cartId },
    fields: ["id", "items.variant_id", "items.metadata", "credit_lines.*"],
  })
  return (data?.[0] as CartLines | undefined) ?? null
}

/** ADDING TO A CART (every way in, `addToCartWorkflow`): goods do not go into a gift-card cart, nor a gift card into a cart of goods. */
export const assertGiftCardAddAllowed = async (
  cartId: string,
  adding: CartLines["items"],
  container: Container
): Promise<void> => {
  if (!cartHasGiftCardPurchase(adding) && !cartHasGoods(adding)) return
  const facts = await loadGiftCardCartFacts(cartId, container)
  const refusal = giftCardMixRefusal(facts?.items, adding)
  if (refusal) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, refusal.message)
}

/**
 * PLACING A GIFT-CARD CART (every way of placing, the complete-cart hook): nothing beside the card, and nothing paid by a gift card or
 * points. The routes refuse these already; this holds the rule against a cart that reached the state some other way (a credit put on
 * while the cart still held goods, then the goods removed).
 */
export const assertGiftCardCartPlaceable = async (cartId: string, container: Container): Promise<void> => {
  const facts = await loadGiftCardCartFacts(cartId, container)
  if (!cartHasGiftCardPurchase(facts?.items)) return
  if (cartHasGoods(facts?.items)) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, GIFT_CARD_PURCHASE_MIXED_MESSAGE)
  if (giftCardCredits(facts?.credit_lines).length || loyaltyCredits(facts?.credit_lines).length)
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, GIFT_CARD_PURCHASE_NO_CREDIT_MESSAGE)
}
