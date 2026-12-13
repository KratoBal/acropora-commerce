import { z } from "@medusajs/framework/zod"

import { SHIPPING_CLASSES } from "../../../workflows/utils/compute-shipping-class"

export const StoreGetShippingLinesParams = z
  .object({
    shipping_class: z.enum(SHIPPING_CLASSES),
  })
  .strict()
