import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { conversationsOf, type Pg } from "../../../../../workflows/utils/sutyerak/conversations"

/** GET /store/customers/me/sutyerak: the signed-in customer's own earlier conversations, the newest first (the stock /store/customers/me* middleware requires the session). */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  res.setHeader("Cache-Control", "no-store")
  const pg = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION) as unknown as Pg
  const rows = await conversationsOf(pg, req.auth_context.actor_id)
  res.json({ conversations: rows.map(({ id, title, last_at }) => ({ id, title, last_at: new Date(last_at).toISOString() })) })
}
