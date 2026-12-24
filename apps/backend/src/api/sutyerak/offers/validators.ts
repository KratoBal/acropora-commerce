import { z } from "@medusajs/framework/zod"

/** Ten products come out of one search of the AI, some with several variants. */
export const SKUS_MAX = 200

export const PostSutyerakOffers = z.object({ skus: z.array(z.string().trim().min(1).max(200)).min(1).max(SKUS_MAX) }).strict()

export type PostSutyerakOffersType = z.infer<typeof PostSutyerakOffers>
