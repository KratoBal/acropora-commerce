import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { CARD_MINIMUM_MESSAGE, isBelowCardMinimum } from "../workflows/utils/card-minimum"
import { STRIPE_PROVIDER_ID } from "../workflows/utils/stripe-config"

/** A Stripe session made directly on the payment collection: under the card minimum no intent is made (`card-minimum.ts`). */
export const cardMinimumBeforeSession = async (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  const providerId = (req.body as { provider_id?: unknown } | undefined)?.provider_id
  if (providerId !== STRIPE_PROVIDER_ID) {
    next()
    return
  }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "payment_collection",
    filters: { id: req.params.id },
    fields: ["id", "amount", "currency_code"],
  })
  const collection = data?.[0] as { amount?: unknown; currency_code?: string } | undefined
  if (collection && isBelowCardMinimum(Number(collection.amount), collection.currency_code)) {
    res.status(400).json({ type: "not_allowed", message: CARD_MINIMUM_MESSAGE })
    return
  }
  next()
}
