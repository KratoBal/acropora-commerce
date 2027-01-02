import { z } from "@medusajs/framework/zod"

/** The token comes in the body, never in the path: a path is what access logs keep. */
const token = z.string().trim().min(1).max(600)

export const StoreViewStaffCartLink = z.object({ token }).strict()
export type StoreViewStaffCartLinkType = z.infer<typeof StoreViewStaffCartLink>

/** EXACTLY ONE of the postcode and the phone number. */
export const StoreOpenStaffCartLink = z
  .object({
    token,
    postal_code: z.string().trim().min(1).max(20).optional(),
    phone: z.string().trim().min(1).max(40).optional(),
  })
  .strict()
  .refine((body) => !body.postal_code !== !body.phone, { message: "Give a postal_code or a phone, not both." })

export type StoreOpenStaffCartLinkType = z.infer<typeof StoreOpenStaffCartLink>
