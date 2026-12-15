import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { handleBrevoNewsletterWebhook } from "../../../../workflows/utils/brevo-newsletter-webhook"

/**
 * POST /hooks/brevo/newsletter
 *
 * Brevo's call when someone leaves through a campaign (card 33d257e5, S2). Outside `/store` and `/admin`, so the framework adds no auth
 * of its own: the secret header is the gate, and the leaving is recorded only after Brevo itself confirms it. All the rules are in
 * `brevo-newsletter-webhook.ts`.
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const answer = await handleBrevoNewsletterWebhook(req.scope, req.headers as Record<string, unknown>, req.body)
  res.status(answer.status).json(answer.body)
}
