import { z } from "@medusajs/framework/zod"

/** The OS's list of the mails that did not go (Levélsablonok): only the stuck ones, paged. */
export const AdminGetWebshopMailOutboxParams = z
  .object({
    stuck: z.literal("true"),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict()

export type AdminGetWebshopMailOutboxParamsType = z.infer<typeof AdminGetWebshopMailOutboxParams>

/** Who throws the mail away: the OS sends the colleague's name and id (one short line, it is kept on the row). */
export const AdminPostWebshopMailDiscard = z
  .object({
    discarded_by: z.string().trim().min(1).max(200),
  })
  .strict()

export type AdminPostWebshopMailDiscardType = z.infer<typeof AdminPostWebshopMailDiscard>

