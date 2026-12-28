import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { GIFT_CARD_MODULE } from "../../../modules/gift-card"
import type GiftCardModuleService from "../../../modules/gift-card/service"
import { giftCardsOnSale } from "../../../workflows/utils/gift-card-purchase-operations"

/**
 * THE DESIGNS ON OFFER (card fc2b3d19, S3): the active ones, in the page's order, with both names and the picture. An empty list
 * means the OS has written none yet: the storefront then shows its own trial cards.
 *
 * `on_sale` (card 7d973b2c) says whether a card can be bought at all now; false: the page shows no form and no trial cards.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const designs = await req.scope
    .resolve<GiftCardModuleService>(GIFT_CARD_MODULE)
    .listGiftCardDesigns({ active: true }, { select: ["slug", "name_hu", "name_en", "image_url"], order: { sort: "ASC" } })
  res.json({ designs, on_sale: giftCardsOnSale(designs.length) })
}
