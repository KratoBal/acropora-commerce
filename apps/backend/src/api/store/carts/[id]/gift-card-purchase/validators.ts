import { z } from "@medusajs/framework/zod"

/**
 * The shape only; the rules (amounts, lengths, the address, the time) are `validateGiftCardPurchase`'s, so the refusal names the field
 * with the storefront's code. Strict: an unknown key is refused.
 */
export const StorePostCartGiftCardPurchase = z
  .object({
    design_id: z.string().max(100),
    amount: z.number(),
    message: z.string().max(2000).optional(),
    from_name: z.string().max(500).optional(),
    recipient_email: z.string().max(320).optional(),
    to_self: z.boolean().optional(),
    send_at: z.string().max(64).nullable().optional(),
  })
  .strict()

export type StorePostCartGiftCardPurchaseType = z.infer<typeof StorePostCartGiftCardPurchase>
