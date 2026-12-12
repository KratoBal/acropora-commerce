import { z } from "@medusajs/framework/zod"

/** The shape of a purchase's `design_id` (S1, `gift-card-purchase.ts`): the slug a purchase names. */
const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/
/** A shop path: one slash, then neither `/` nor `\`, no whitespace (the home page's rule, barracuda #551). */
const SHOP_PATH = /^\/(?![/\\])[^\s\\]*$/

const design = z
  .object({
    slug: z.string().regex(SLUG, "a-z, 0-9 and dashes, at most 40"),
    name_hu: z.string().trim().min(1).max(40),
    name_en: z.string().trim().min(1).max(40),
    image_url: z
      .string()
      .max(1000)
      .refine((v) => /^https:\/\/[^\s]+$/.test(v) || SHOP_PATH.test(v), "An image address is https or a shop path")
      .nullable(),
  })
  .strict()

/**
 * THE DESIGNS, THE WHOLE LIST (card fc2b3d19, S3): the OS writes every active design, in the page's order, at most six (Balázs:
 * six designs); a slug twice is refused.
 */
export const AdminPutGiftCardDesigns = z
  .object({ designs: z.array(design).max(6) })
  .strict()
  .refine((body) => new Set(body.designs.map((d) => d.slug)).size === body.designs.length, "A slug may appear once")

export type AdminPutGiftCardDesignsType = z.infer<typeof AdminPutGiftCardDesigns>
