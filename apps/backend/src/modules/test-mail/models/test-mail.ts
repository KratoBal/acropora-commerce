import { model } from "@medusajs/framework/utils"

/**
 * A TEST SHOP'S MAIL, KEPT INSTEAD OF SENT (acrobot 76650, 76657; task teszt-levelgyujto-commerce). On a shop that is not production
 * (`ACROPORA_SHOP_ENV`), with `ACROPORA_WEBSHOP_MAIL_SINK` not `redirect`, every shop mail lands here and goes to nobody. The module
 * is not even loaded on the production shop. The body may carry customer data copied from production: read by an admin only
 * (`/admin/test-mails`), the list without the body.
 */
export const TestMail = model
  .define("test_mail", {
    id: model.id({ prefix: "tmail" }).primaryKey(),
    /** The template (`order-placed`, `unas-closing`, ...) and the trigger it was sent for. */
    template: model.text(),
    trigger_type: model.text().nullable(),
    resource_type: model.text().nullable(),
    resource_id: model.text().nullable(),
    /** The mail's own key: a retried mail is kept once, as the notification module keeps it once. */
    idempotency_key: model.text().nullable(),
    /** The REAL recipient: the one it would have gone to. */
    to: model.text(),
    subject: model.text(),
    text: model.text(),
    html: model.text().nullable(),
  })
  .indexes([{ on: ["idempotency_key"], unique: true, where: "deleted_at IS NULL AND idempotency_key IS NOT NULL" }, { on: ["created_at"] }])

export default TestMail
