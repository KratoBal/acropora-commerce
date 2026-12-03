import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { discardWebshopMail } from "../../../../../../workflows/utils/webshop-mail/deliver"
import type { AdminPostWebshopMailDiscardType } from "../../validators"

/**
 * POST /admin/webshop-mail/outbox/:id/discard {discarded_by}
 *
 * A stuck mail thrown away (card ab9a3cff: the OS's "Elvetés" button, after a confirmation). It is never sent and not listed again;
 * who and when stay on the row. 200: the discarded row (`StuckMail`). 404: no such mail (the newsletter items of the list have no
 * outbox row either). 409: it has gone already, it was discarded before, or the outbox job is sending it right now (`in_flight`: try again in a minute).
 */
export const POST = async (req: MedusaRequest<AdminPostWebshopMailDiscardType>, res: MedusaResponse) => {
  const result = await discardWebshopMail(req.scope, req.params.id, req.validatedBody.discarded_by)
  if (result.status === "not_found") {
    res.status(404).json({ message: "Nincs ilyen levél a webshop levél-sorában." })
    return
  }
  if (result.status === "sent") {
    res.status(409).json({ message: "Ez a levél már kiment, nem lehet elvetni." })
    return
  }
  if (result.status === "discarded_already") {
    res.status(409).json({ message: "Ezt a levelet már elvetették." })
    return
  }
  if (result.status === "in_flight") {
    res.status(409).json({ message: "Ez a levél éppen most megy ki, most nem lehet elvetni. Próbáld újra egy perc múlva." })
    return
  }
  res.json(result.item)
}
