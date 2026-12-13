import { z } from "@medusajs/framework/zod"

export const StoreGetProductShippingParams = z
  .object({
    product_id: z.string().min(1),
  })
  .strict()
