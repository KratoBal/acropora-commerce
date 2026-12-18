import { z } from "@medusajs/framework/zod"

/** The test shop's collected mails, newest first (task teszt-levelgyujto-commerce). */
export const AdminGetTestMailsParams = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    offset: z.coerce.number().int().min(0).default(0),
    since: z.string().datetime({ offset: true }).optional(),
    template: z.string().trim().min(1).max(100).optional(),
  })
  .strict()

export type AdminGetTestMailsParamsType = z.infer<typeof AdminGetTestMailsParams>
