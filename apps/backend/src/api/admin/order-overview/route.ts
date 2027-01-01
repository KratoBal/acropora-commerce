import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"

import { loadOrderQueryPage } from "../../../services/order-query-loader"
import { medusaOrderQueryLoader } from "../../../services/order-query-medusa-loader"

/**
 * THE ORDER LIST FOR THE ACROPORA OS ("Rendelések"): one page of orders, newest
 * first, each with its business status, buyer, shipping, payment, mixed-cart
 * pair and customer signals (`order-query-projection.ts`). Admin only, like
 * every `/admin` route. Invoicing and parcels are the OS's own records, so
 * `invoice_status` stays null here.
 *
 * With `order_id` it answers with that one order's row, the same as on its page.
 * The OS's order page needs the customer signals of one order, and read the whole
 * list for them: five seconds at a thousand orders (card 52fe30b1).
 *
 * With `view=current` it answers with the orders that still need somebody, and `count` is their number: the open ones, and the called-off
 * ones whose bank transfer is to be sent back (`order-current-ids.ts`, card 5f3248f4). Without it, every order as before.
 *
 * With `order_ids` (comma-separated, at most a hundred) it answers with those orders, in the order they were asked for: the OS picks them by
 * what only it knows, such as the invoice. `count` is then how many were asked for, not how many were found.
 *
 * The query is checked here, not in `middlewares.ts`, so this read touches no
 * shared file.
 */
export const AdminGetOrderOverviewParams = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0),
    order_id: z.string().startsWith("order_").max(64).optional(),
    order_ids: z
      .string()
      .transform((ids) => ids.split(","))
      .pipe(z.array(z.string().startsWith("order_").max(64)).max(100))
      .optional(),
    view: z.literal("current").optional(),
  })
  .strict()
  .refine((query) => [query.order_id, query.order_ids, query.view].filter(Boolean).length < 2, {
    message: "order_id, order_ids and view do not go together",
  })

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const parsed = AdminGetOrderOverviewParams.safeParse(req.query ?? {})
  if (!parsed.success)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid order overview query: ${parsed.error.issues.map((issue) => issue.message).join("; ")}`,
    )
  const page = await loadOrderQueryPage(medusaOrderQueryLoader(req.scope, parsed.data))
  res.json(page)
}
