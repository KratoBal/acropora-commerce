import { z } from "@medusajs/framework/zod"

import { ACCENT_MIN_CONTRAST, contrastWithWhite, isHexColor } from "../../../modules/brand/contrast"

const text = z.string().trim().min(1)

/**
 * The whole brand record, as the Acropora OS sends it (SEO P0 PR 11). Every
 * key is required, so an OS that forgets one is refused rather than leaving
 * an old value in place; `null` is how a field is cleared.
 */
/**
 * An https image address, and ONE OF THE SHOP'S OWN (barracuda on #1083): the storefront loads images only from the file backend's `/static/` (its `next/image` patterns and CSP say so), so a foreign
 * host would break there and, until the CSP is enforced, could carry a tracking pixel. The prefix is `MEDUSA_FILE_BACKEND_URL`, the public image address the shop REFUSES to start without
 * (`verify-file-backend-url.ts`); read at validation time so a test sets its own. Unset (a local run): https is all that is asked.
 */
const imageUrl = z
  .string()
  .url()
  .max(2000)
  .refine((v) => v.startsWith("https://"), "Only an https address")
  // NO WHITESPACE IN THE RAW TEXT (barracuda on #1084): `new URL` encodes a space, but the raw text is what is stored, and in a srcset ("a.jpg 1x, https://other/p.gif 2x") a space
  // and a comma make a second candidate on another host
  .refine((v) => !/\s/.test(v), "No whitespace in an image address")
  .refine((v) => {
    const prefix = process.env.MEDUSA_FILE_BACKEND_URL?.trim()
    if (!prefix) return true
    // compared as NORMALISED addresses: `https://host/static/../x` is `https://host/x` to the browser (barracuda on #1083)
    try {
      const image = new URL(v)
      const own = new URL(prefix.replace(/\/+$/, "") + "/")
      return image.origin === own.origin && image.pathname.startsWith(own.pathname)
    } catch {
      return false
    }
  }, "The image must be one uploaded to the shop (the file backend's address)")

/**
 * THE BRAND PAGE TEMPLATE'S FIELDS (card 15b5ad54). All OPTIONAL in the body: an OS that does not know them yet (before its projection step) keeps working, and an ABSENT key
 * leaves the stored value as it is; `null` clears it. Every list is capped (4 facts, 3 pictures), every picture has an alt text, and the accent colour must carry white text at 4.5:1.
 */
const templateFields = {
  accent_color: z
    .string()
    .nullable()
    .optional()
    .refine((v) => v == null || isHexColor(v), "A #rrggbb colour")
    .refine((v) => v == null || !isHexColor(v) || contrastWithWhite(v) >= ACCENT_MIN_CONTRAST, `The colour must carry white text at ${ACCENT_MIN_CONTRAST}:1`),
  hero_image_url: imageUrl.nullable().optional(),
  hero_image_mobile_url: imageUrl.nullable().optional(),
  tagline: z.string().trim().max(140).nullable().optional(),
  facts: z
    .array(z.object({ value: z.string().trim().min(1).max(40), label: z.string().trim().min(1).max(60) }).strict())
    .max(4)
    .nullable()
    .optional(),
  gallery: z
    .array(z.object({ url: imageUrl, alt: z.string().trim().min(1).max(200) }).strict())
    .max(3)
    .nullable()
    .optional(),
  category_images: z
    .record(z.string().min(1).max(120), imageUrl)
    .refine((m) => Object.keys(m).length <= 50, "At most 50 categories")
    .nullable()
    .optional(),
  show_tile_section: z.boolean().optional(),
}

export const AdminPutBrand = z
  .object({
    name: text,
    handle: z
      .string()
      .min(1)
      .regex(/^[^\s/?#]+$/, "A handle is one URL segment"),
    description: z.string().nullable(),
    intro: z.string().nullable(),
    seo_title: z.string().max(120).nullable(),
    meta_description: z.string().max(320).nullable(),
    logo_url: z.string().url().nullable(),
    website_url: z.string().url().nullable(),
    ...templateFields,
  })
  .strict()

export const AdminPutProductBrand = z
  .object({ os_brand_id: z.string().min(1).nullable() })
  .strict()

export type AdminPutBrandType = z.infer<typeof AdminPutBrand>
export type AdminPutProductBrandType = z.infer<typeof AdminPutProductBrand>
