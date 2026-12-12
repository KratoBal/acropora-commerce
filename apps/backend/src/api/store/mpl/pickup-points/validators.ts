import { z } from "@medusajs/framework/zod";

import {
  DEFAULT_PICKUP_POINT_SEARCH_LIMIT,
  MAX_PICKUP_POINT_SEARCH_LIMIT,
} from "../../../../services/pickup-point-search";

// As GLS's: the MPL directory is only ever searched, never handed over whole.
export const StoreGetMplPickupPointsParams = z
  .object({
    q: z.string().trim().min(1).max(100),
    option_id: z.string().trim().min(1).max(100),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(MAX_PICKUP_POINT_SEARCH_LIMIT)
      .default(DEFAULT_PICKUP_POINT_SEARCH_LIMIT),
  })
  .strict();

export type StoreGetMplPickupPointsParamsType = z.infer<
  typeof StoreGetMplPickupPointsParams
>;
