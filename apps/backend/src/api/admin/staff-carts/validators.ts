import { z } from "@medusajs/framework/zod"

/**
 * The OS fills `actor` from the signed-in user, not from its browser. AN INTERNAL ID, never a name or an e-mail address: it
 * stays in the cart's metadata (barracuda, #1412 review).
 */
const actor = z.string().regex(/^[A-Za-z0-9_-]{1,120}$/)

const item = z
  .object({
    variant_id: z.string().trim().min(1).max(100),
    quantity: z.number().int().min(1).max(999),
  })
  .strict()

const text = z.string().trim().max(200)

const address = z
  .object({
    first_name: text.optional(),
    last_name: text.optional(),
    company: text.optional(),
    address_1: text.optional(),
    address_2: text.optional(),
    city: text.optional(),
    postal_code: text.optional(),
    phone: text.optional(),
    country_code: z.string().trim().toLowerCase().length(2).default("hu"),
  })
  .strict()

/**
 * A telephone order's cart. EXACTLY ONE of `email` and `customer_id`: an account is bound only when the colleague picked
 * the customer from the list, never because an e-mail address happens to match, and an account's cart goes to the
 * account's own address.
 */
export const AdminCreateStaffCart = z
  .object({
    actor,
    email: z.string().trim().toLowerCase().email().max(254).optional(),
    customer_id: z.string().trim().min(1).max(100).optional(),
    items: z.array(item).min(1).max(50),
    shipping_address: address.optional(),
  })
  .strict()
  .refine((body) => !body.email !== !body.customer_id, { message: "Give an email or a customer_id, not both." })

export type AdminCreateStaffCartType = z.infer<typeof AdminCreateStaffCart>

export const AdminAddStaffCartItem = item
export type AdminAddStaffCartItemType = z.infer<typeof AdminAddStaffCartItem>

/** 0 removes the line. */
export const AdminSetStaffCartLine = z.object({ quantity: z.number().int().min(0).max(999) }).strict()
export type AdminSetStaffCartLineType = z.infer<typeof AdminSetStaffCartLine>

/** At least one of the two; the address is the whole new delivery address. */
export const AdminChangeStaffCartContact = z
  .object({
    actor,
    email: z.string().trim().toLowerCase().email().max(254).optional(),
    shipping_address: address.optional(),
  })
  .strict()
  .refine((body) => !!body.email || !!body.shipping_address, { message: "Give an email or a shipping_address." })
export type AdminChangeStaffCartContactType = z.infer<typeof AdminChangeStaffCartContact>

export const AdminSendStaffCartLink = z.object({ actor }).strict()
export type AdminSendStaffCartLinkType = z.infer<typeof AdminSendStaffCartLink>
