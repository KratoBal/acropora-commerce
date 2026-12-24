import { z } from "@medusajs/framework/zod"

/** The sizes are the storefront's contract (`apps/storefront/src/lib/sutyerak/szerzodes.ts`); a test holds the two together. */
export const QUESTION_MAX = 1_000
export const HISTORY_MAX = 20
export const MESSAGE_MAX = 4_000
export const HANDLE_MAX = 200

/** The HANDLE of the product page the customer has open: the route reads its name from our database, because the name goes among the model's instructions. */
const viewing = z.string().trim().min(1).max(HANDLE_MAX).optional()

export const StorePostSutyerakQuestion = z
  .object({
    message: z.string().trim().min(1).max(QUESTION_MAX),
    history: z
      .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(MESSAGE_MAX), viewing }).strict())
      .max(HISTORY_MAX),
    viewing,
    /** The signed-in customer's conversation this question goes on with (the last answer's `conversation`). */
    conversation: z.string().trim().min(1).max(64).optional(),
  })
  .strict()

export type StorePostSutyerakQuestionType = z.infer<typeof StorePostSutyerakQuestion>
