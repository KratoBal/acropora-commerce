import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { addToCartWorkflow, deleteLineItemsWorkflow } from "@medusajs/medusa/core-flows"

import { COMMERCE_SETTINGS_MODULE } from "../../../../../modules/commerce-settings"
import { getGiftCardAmountLimits } from "../../../../../modules/commerce-settings/accessor"
import { GIFT_CARD_MODULE } from "../../../../../modules/gift-card"
import type GiftCardModuleService from "../../../../../modules/gift-card/service"
import { giftCardCredits } from "../../../../../workflows/utils/gift-card-credit"
import {
  buildGiftCardPurchaseLine,
  cartHasGoods,
  GIFT_CARD_PURCHASE_MIXED_MESSAGE,
  GIFT_CARD_PURCHASE_NO_CREDIT_MESSAGE,
  isGiftCardPurchaseLine,
  validateGiftCardPurchase,
  designOffered,
  GIFT_CARD_DESIGN_MESSAGE,
  GIFT_CARD_SALE_OFF,
} from "../../../../../workflows/utils/gift-card-purchase"
import { giftCardCaptureAllowed, trialDesignsTaken } from "../../../../../workflows/utils/gift-card-purchase-operations"
import { loyaltyCredits } from "../../../../../workflows/utils/loyalty/loyalty-credit"
import type { StorePostCartGiftCardPurchaseType } from "./validators"

type CartRow = {
  id: string
  completed_at?: string | Date | null
  items?: { id: string; variant_id?: string | null; metadata?: Record<string, unknown> | null }[] | null
  credit_lines?: { reference?: string | null }[] | null
}

const loadCart = async (scope: MedusaRequest["scope"], id: string): Promise<CartRow | null> => {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "cart",
    filters: { id },
    fields: ["id", "completed_at", "items.id", "items.variant_id", "items.metadata", "credit_lines.*"],
  })
  return (data[0] as CartRow | undefined) ?? null
}

/**
 * POST /store/carts/:id/gift-card-purchase: puts a gift card on the cart (card fc2b3d19, S1), with what the customer chose. A cart holds
 * one: a new choice replaces the earlier line. Nothing is issued or charged here: the card is issued and mailed at its time after the order
 * is paid (slice S2).
 *
 * 400 a choice the shop does not take (the code names the field); 404 no cart; 409 already ordered, goods in the cart, or a gift card or
 * points already paying it, or gift cards not on sale now.
 */
export const POST = async (req: MedusaRequest<StorePostCartGiftCardPurchaseType>, res: MedusaResponse) => {
  if (!giftCardCaptureAllowed()) {
    res.status(409).json(GIFT_CARD_SALE_OFF)
    return
  }
  const cart = await loadCart(req.scope, req.params.id)
  if (!cart) {
    res.status(404).json({ code: "cart_not_found", message: "Nincs ilyen kosár." })
    return
  }
  if (cart.completed_at) {
    res.status(409).json({ code: "cart_already_ordered", message: "Ebből a kosárból már rendelés lett." })
    return
  }
  if (cartHasGoods(cart.items)) {
    res.status(409).json({ code: "gift_card_purchase_mixed_cart", message: GIFT_CARD_PURCHASE_MIXED_MESSAGE })
    return
  }
  if (giftCardCredits(cart.credit_lines as never).length || loyaltyCredits(cart.credit_lines as never).length) {
    res.status(409).json({ code: "gift_card_purchase_no_credit", message: GIFT_CARD_PURCHASE_NO_CREDIT_MESSAGE })
    return
  }

  const limits = await getGiftCardAmountLimits(req.scope.resolve(COMMERCE_SETTINGS_MODULE))
  const checked = validateGiftCardPurchase(req.validatedBody, limits)
  if (!checked.ok) {
    res.status(400).json(checked.refusal)
    return
  }
  // S3: only an active design; with a Stripe test key and no design at all, S1's shape check alone
  const offered = await req.scope
    .resolve<GiftCardModuleService>(GIFT_CARD_MODULE)
    .listGiftCardDesigns({ active: true }, { select: ["slug"] })
  if (!designOffered(checked.purchase.design_id, offered.map((design) => design.slug), trialDesignsTaken())) {
    res.status(400).json({ code: "gift_card_design_invalid", message: GIFT_CARD_DESIGN_MESSAGE })
    return
  }

  const earlier = (cart.items ?? []).filter(isGiftCardPurchaseLine).map((item) => item.id)
  if (earlier.length) {
    await deleteLineItemsWorkflow(req.scope).run({ input: { cart_id: cart.id, ids: earlier } })
  }
  await addToCartWorkflow(req.scope).run({
    input: { cart_id: cart.id, items: [buildGiftCardPurchaseLine(checked.purchase)] },
  })

  res.status(200).json({ gift_card_purchase: checked.purchase })
}
