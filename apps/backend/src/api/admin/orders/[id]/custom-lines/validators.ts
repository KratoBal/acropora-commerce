import { z } from "@medusajs/framework/zod"

/** No control characters or line breaks: the title goes to the invoice and the mails as one line. */
const ONE_LINE = /^[^\p{Cc}\u2028\u2029]*$/u

export const AdminPostOrderCustomLine = z
  .object({
    /** One per press of the button: the same one sent again makes no second line. */
    request_id: z.string().uuid(),
    title: z.string().trim().min(1).max(200).regex(ONE_LINE),
    quantity: z.number().int().min(1).max(999),
    /** Gross, whole forints; the cap is against a mistyped zero. */
    unit_price: z.number().int().min(0).max(2_000_000),
    /** The order's `total` the colleague saw. */
    expected_total: z.number().min(0),
    /** The OS user's id, as stated (the admin key is the same for every OS user). */
    actor: z.string().trim().min(1).max(100),
  })
  .strict()

export type AdminPostOrderCustomLineType = z.infer<typeof AdminPostOrderCustomLine>
