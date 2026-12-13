import { z } from "@medusajs/framework/zod"

import { SHIPPING_CLASSES } from "../../../workflows/utils/compute-shipping-class"

export const StoreGetShippingLinesParams = z
  .object({
    shipping_class: z.enum(SHIPPING_CLASSES),
    /** With a cart: the answer also carries the goods total the courier price compares to the threshold (`goods_total_huf`). */
    cart_id: z.string().min(1).optional(),
  })
  .strict()
