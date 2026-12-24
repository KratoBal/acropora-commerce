import { model } from "@medusajs/framework/utils"

/**
 * A SIGNED-IN CUSTOMER'S CONVERSATION WITH THE SHOP'S CHAT (card 99a83bee). A GUEST HAS NONE: nothing a guest writes is stored anywhere. The customer reads it back in the
 * window; when they delete their account, `title` and `turns` are emptied and `questions` stays, so the use can still be counted.
 *
 *   title      the first question, as the list of earlier conversations shows it
 *   turns      `[{ question, answer, at }]`, the oldest first
 *   questions  how many were answered
 */
export const SutyerakConversation = model
  .define("sutyerak_conversation", {
    id: model.id({ prefix: "sutcon" }).primaryKey(),
    customer_id: model.text(),
    title: model.text(),
    turns: model.json(),
    questions: model.number(),
    last_at: model.dateTime(),
  })
  .indexes([{ name: "IDX_sutyerak_conversation_customer", on: ["customer_id", "last_at"], where: "deleted_at IS NULL" }])

export default SutyerakConversation
