import { model } from "@medusajs/framework/utils"

/**
 * A GIFT CARD BOUGHT IN THE SHOP (card fc2b3d19, slice S2): one per order (a gift-card cart holds one card), from the line's choices
 * (`acropora_gift_card_purchase`, slice S1), until the card is issued and mailed.
 *
 *   placed     recorded from the order; the card payment is not captured yet
 *   paid       captured at once (a gift card has no shipment to wait for); waits for `send_at`
 *   issuing    the card exists (`gift_card_id`), its code mail is on its way; the code itself is kept NOWHERE
 *   sent       the code mail went out (`sent_at`)
 *   void       nothing to capture (the order was canceled, or its payment is not a card): no card; or the order was canceled
 *              after the sale, and the card issued for it is disabled (`recallPurchasedGiftCard`)
 *   capture_failed  the capture was refused every time it was tried: no card, reported
 *
 * A code mail that fails disables the card and puts the row back to `paid`: the next attempt issues a NEW card, so no live card
 * exists whose code nobody holds. `expires_at` is fixed at the purchase (12 months from the order; Balázs), not at the issue.
 */
export const GiftCardPurchase = model
  .define("gift_card_purchase", {
    id: model.id({ prefix: "gcpur" }).primaryKey(),
    order_id: model.text(),
    display_id: model.number().nullable(),
    state: model.text().default("placed"),
    design_id: model.text(),
    amount: model.number(),
    currency_code: model.text().default("huf"),
    message: model.text(),
    from_name: model.text(),
    buyer_email: model.text(),
    /** null: the card goes to the buyer (`to_self`). */
    recipient_email: model.text().nullable(),
    to_self: model.boolean().default(false),
    /** null: as soon as it is paid. */
    send_at: model.dateTime().nullable(),
    expires_at: model.dateTime(),
    gift_card_id: model.text().nullable(),
    captured_at: model.dateTime().nullable(),
    /** When the current issue began: an `issuing` row older than the claim is looked at again. */
    issued_at: model.dateTime().nullable(),
    sent_at: model.dateTime().nullable(),
    /** The buyer's mails: the purchase's confirmation, and the notice that the card went out (not for `to_self`). */
    confirmed_at: model.dateTime().nullable(),
    notified_at: model.dateTime().nullable(),
    attempts: model.number().default(0),
    next_attempt_at: model.dateTime().nullable(),
    last_error: model.text().nullable(),
  })
  .indexes([
    { name: "IDX_gift_card_purchase_order_unique", on: ["order_id"], unique: true, where: "deleted_at IS NULL" },
    { name: "IDX_gift_card_purchase_state", on: ["state"], where: "deleted_at IS NULL" },
  ])

export default GiftCardPurchase
