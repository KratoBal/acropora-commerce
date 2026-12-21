import { randomUUID } from "node:crypto"

import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { WEBSHOP_MAIL_REDIRECT_ENV, WEBSHOP_MAIL_SINK_ENV, webshopMailRedirect } from "../../../../../workflows/utils/webshop-mail-config"
import { sendShopMail } from "../../../../../workflows/utils/webshop-mail/send"
import { LIST_FIELDS, collectorOrNotFound } from "../../helpers"

/**
 * POST /admin/test-mails/:id/forward: one collected mail to the shop's REDIRECT ADDRESS only (acrobot 76657; task
 * teszt-levelgyujto-commerce, second PR). No address can be named: the mail goes the old redirect way (`ACROPORA_WEBSHOP_MAIL_SINK`
 * forced to `redirect` for this one send), so it carries the "TESZT: az eredeti címzett ..." marking, and without a redirect address
 * it is refused, never sent to the real recipient. A fresh key per forward: the notification module would keep a repeated key single.
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const env = process.env
  const collector = collectorOrNotFound(req.scope, env)
  if (webshopMailRedirect(env).kind !== "to")
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `A továbbküldés a próbacímre megy, de a ${WEBSHOP_MAIL_REDIRECT_ENV} nincs beállítva.`)
  const [row] = await collector.listTestMails({ id: req.params.id }, { select: [...LIST_FIELDS, "text", "html"], take: 1 })
  if (!row) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Nincs ilyen teszt-levél.")
  await sendShopMail(
    req.scope,
    {
      to: row.to,
      template: row.template as never,
      trigger: row.trigger_type ?? undefined,
      // the collected mail's own id, not the order's: with the order's id the order history would show a "sent" mail the customer never
      // got (barracuda 76858); a forward reached the redirect address only
      resource_id: row.id,
      // random, not the clock: two forwards within one millisecond got one key, and the module kept only the first
      idempotency_key: `test-mail-forward:${row.id}:${randomUUID()}`,
      content: { subject: row.subject, text: row.text ?? "", html: row.html ?? "" },
    },
    { ...env, [WEBSHOP_MAIL_SINK_ENV]: "redirect" }
  )
  res.json({ forwarded: true })
}
