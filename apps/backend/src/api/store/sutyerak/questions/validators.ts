import { z } from "@medusajs/framework/zod"

/** The sizes are the storefront's contract (`apps/storefront/src/lib/sutyerak/szerzodes.ts`); a test holds the two together. */
export const QUESTION_MAX = 1_000
export const HISTORY_MAX = 20
export const MESSAGE_MAX = 4_000
export const PRODUCT_NAME_MAX = 200

const viewing = z.string().trim().min(1).max(PRODUCT_NAME_MAX).optional()

export const StorePostSutyerakQuestion = z
  .object({
    message: z.string().trim().min(1).max(QUESTION_MAX),
    history: z
      .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(MESSAGE_MAX), viewing }).strict())
      .max(HISTORY_MAX),
    viewing,
  })
  .strict()

export type StorePostSutyerakQuestionType = z.infer<typeof StorePostSutyerakQuestion>
