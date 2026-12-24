import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { sutyerakWhenOn } from "../../../workflows/utils/sutyerak/settings"

/** GET /store/sutyerak: whether the shop's chat is on (card 99a83bee), and whether the caller is a signed-in customer. */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  res.setHeader("Cache-Control", "no-store")
  res.json({ enabled: (await sutyerakWhenOn(req.scope)) !== null, signed_in: Boolean(req.auth_context?.actor_id) })
}
