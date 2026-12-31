import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { BANK_TRANSFER_PROVIDER_ID } from "../modules/acropora-transfer"
import { TRANSFER_REFUND_METADATA_KEY } from "../workflows/utils/transfer-refund-mark"

/**
 * THE ORDERS THAT STILL NEED SOMEBODY, newest first (card 5f3248f4). The OS's order list opens on these, and read every order of the shop
 * for them: 5 seconds at a thousand orders, and nothing beyond the thousandth.
 *
 *   open           not canceled, and neither "Megrendelés lezárva" nor "Sikertelenül lezárt". An order WITHOUT a status row is open: it
 *                  is one whose first status was not written, and leaving it out would hide it from everybody.
 *   transfer due   a called-off order whose bank transfer came in and nobody recorded sending it back. The exact amount is the row's
 *                  own (`transfer_refund`, one rule with the record); here a payment that was captured is enough, so an order may be
 *                  given that turns out to owe nothing, and none that owes is left out.
 *
 * ONE statement over the shop's database: the status lives in our module, the order and its payment in Medusa's, and no module query
 * joins them. A list of ids from one side into the other would grow with every order ever closed.
 */
export const CURRENT_ORDERS_SQL = `
  with current_orders as (
    select o.id, o.created_at
      from "order" o
      left join order_business_status s on s.order_id = o.id and s.deleted_at is null
     where o.deleted_at is null
       and (
         (o.status <> 'canceled' and (s.status is null or s.status not in ('closed', 'closed_unsuccessfully')))
         or (
           (o.status = 'canceled' or s.status = 'closed_unsuccessfully')
           and o.metadata->?->>'amount' is null
           and exists (
             select 1
               from order_payment_collection opc
               join payment p on p.payment_collection_id = opc.payment_collection_id and p.deleted_at is null
               join capture c on c.payment_id = p.id and c.deleted_at is null
              where opc.order_id = o.id and opc.deleted_at is null and p.provider_id = ?
           )
         )
       )
  )
  select (select count(*)::int from current_orders) as count,
         array(select id from current_orders order by created_at desc, id limit ? offset ?) as ids`

type Sql = { raw(sql: string, bindings: unknown[]): Promise<{ rows: { count: number; ids: string[] }[] }> }

export const currentOrderIds = async (
  container: MedusaContainer,
  page: { limit: number; offset: number }
): Promise<{ ids: string[]; count: number }> => {
  const { rows } = await (container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as unknown as Sql).raw(CURRENT_ORDERS_SQL, [
    TRANSFER_REFUND_METADATA_KEY,
    BANK_TRANSFER_PROVIDER_ID,
    page.limit,
    page.offset,
  ])
  return { ids: rows[0].ids, count: rows[0].count }
}
