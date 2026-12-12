import { model } from "@medusajs/framework/utils"

/**
 * A GIFT CARD DESIGN (card fc2b3d19, slice S3): what the customer picks on the storefront's gift card page, and the picture the
 * recipient's mail shows. The Acropora OS writes the whole list (Luca's six designs, replaceable from there); a design the list no
 * longer names is made inactive, never deleted, because a bought card keeps its `design_id` (= `slug`).
 *
 *   slug       the design's id in a purchase (S1's `design_id` shape: a-z, 0-9 and dashes, at most 40)
 *   name_hu    the name the storefront shows, in Hungarian and English
 *   image_url  the picture: https or a shop path; null: the storefront draws its own colour card
 *   sort       the order on the page
 *   active     offered on the page and accepted in a purchase
 */
export const GiftCardDesign = model
  .define("gift_card_design", {
    id: model.id({ prefix: "gcdes" }).primaryKey(),
    slug: model.text(),
    name_hu: model.text(),
    name_en: model.text(),
    image_url: model.text().nullable(),
    sort: model.number().default(0),
    active: model.boolean().default(true),
  })
  .indexes([{ name: "IDX_gift_card_design_slug_unique", on: ["slug"], unique: true, where: "deleted_at IS NULL" }])

export default GiftCardDesign
