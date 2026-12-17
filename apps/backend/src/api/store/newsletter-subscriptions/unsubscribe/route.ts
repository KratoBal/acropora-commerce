import type { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"

import { NEWSLETTER_MODULE } from "../../../../modules/newsletter"
import type NewsletterModuleService from "../../../../modules/newsletter/service"
import { notifyNewsletterUnsubscribed } from "../../../../workflows/utils/webshop-mail/account-mails"
import type { StorePostNewsletterTokenType } from "../validators"

/**
 * The leaving link's page posts its token here (d707cf5f, item 3; see `../helpers.ts`). THE FIRST LEAVING sends the confirmation mail
 * (card cdb171a9; Balázs's UNAS text 10): leaving twice answers the same and mails once. The visitor is answered with `{ result }` and
 * nothing else (the address stays server-side), and the mail can never fail the leaving: `notifyNewsletterUnsubscribed` does not throw,
 * and it is not awaited (a reply that waited for the OS would take longer for a first leaving than for a repeat, and tell them apart).
 */
export const POST = async (req: MedusaStoreRequest<StorePostNewsletterTokenType>, res: MedusaResponse) => {
  const service: NewsletterModuleService = req.scope.resolve(NEWSLETTER_MODULE)
  const now = new Date()
  const outcome = await service.unsubscribeByTokenWithRow(req.validatedBody.token, now)
  if (outcome.result === "unsubscribed" && outcome.changed && outcome.row) {
    void notifyNewsletterUnsubscribed(req.scope, {
      row_id: outcome.row.id,
      email: outcome.row.email,
      name: outcome.row.name,
      language: outcome.row.consent_language,
      left_at: now.getTime(),
    }).catch(() => undefined)
  }
  res.status(200).json({ result: outcome.result })
}
