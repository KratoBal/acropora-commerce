import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { turnsOf, type Pg } from "../../../../../../workflows/utils/sutyerak/conversations"

/** GET /store/customers/me/sutyerak/:id: one of the customer's own conversations. Another customer's is a 404, like one that never was. */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  res.setHeader("Cache-Control", "no-store")
  const pg = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION) as unknown as Pg
  const turns = await turnsOf(pg, req.auth_context.actor_id, req.params.id!)
  if (!turns) {
    res.status(404).json({ type: "not_found", message: "Nincs ilyen beszélgetés." })
    return
  }
  res.json({ turns })
}
