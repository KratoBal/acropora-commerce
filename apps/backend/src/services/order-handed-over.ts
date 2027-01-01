import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

/**
 * THE ORDERS THE BUYER OR THE COURIER HAS, newest first (card 5f3248f4): "Kiszállítás" and "Megrendelés lezárva", not canceled. The invoices
 * are the OS's, so it takes the invoiced ones off this list, and what stays was handed over without a document. Only the id and the status:
 * the list grows with every order ever closed. `closed_unsuccessfully` is not on it, those goods came back.
 */
export const HANDED_OVER_SQL = `
  select o.id, s.status, count(*) over ()::int as count
    from order_business_status s
    join "order" o on o.id = s.order_id
   where s.deleted_at is null and o.deleted_at is null and o.status <> 'canceled' and s.status in ('out_for_delivery', 'closed')
   order by o.created_at desc, o.id
   limit ? offset ?`

export type HandedOverOrder = { id: string; status: "out_for_delivery" | "closed" }

type Sql = { raw(sql: string, bindings: unknown[]): Promise<{ rows: (HandedOverOrder & { count: number })[] }> }

/** `count` is of all of them; past the last page it is 0, as the page is empty. */
export const handedOverOrders = async (
  container: MedusaContainer,
  page: { limit: number; offset: number }
): Promise<{ orders: HandedOverOrder[]; count: number }> => {
  const { rows } = await (container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as unknown as Sql).raw(HANDED_OVER_SQL, [
    page.limit,
    page.offset,
  ])
  return { orders: rows.map(({ id, status }) => ({ id, status })), count: rows[0]?.count ?? 0 }
}
