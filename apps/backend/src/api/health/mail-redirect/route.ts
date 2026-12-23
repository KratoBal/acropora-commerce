import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { isProductionShop, webshopMailRedirect, webshopMailRedirectEntries, webshopMailState } from "../../../workflows/utils/webshop-mail-config"

/**
 * IS THE SHOP'S MAIL REDIRECTED, AS THE RUNNING PROCESS SEES IT (acrobot 78745, 2026-12-23). On opening day the test redirect is switched off by
 * an env change and a deploy; the Coolify does not give the written value back and the fleet cannot read the startup log, so the process says it
 * itself. The state comes from `webshopMailRedirect`, the same function the send path asks (webshop-mail/send.ts), not from whether the variable
 * exists: an empty or blank value is `off`.
 *
 *   off      no redirect: a production shop mails the customer
 *   on       every shop mail goes to one other address
 *   invalid  the value is set but is not one address: no shop mail leaves
 *
 * `off` ALONE DOES NOT MEAN THE CUSTOMER GETS THE MAIL (barracuda, 2026-12-23): a shop not marked production keeps or blocks its mails, and a
 * shop with the switch off or a Gmail key missing sends none. So the answer also says `production_shop` (`isProductionShop`) and `mail_on`
 * (`webshopMailState`). Mail reaches customers only with `off`, `true` and `true`.
 *
 * WHICH CONTAINER ANSWERS (barracuda): right after an env change the old one still answers, and it runs the same commit. `started_at` is when
 * this process started, so a reader can require a start later than its change.
 *
 * Same footing as `/health/release`: outside `/admin` and `/store`, so no auth. It says states and the NUMBER of entries, never an address,
 * a name or a token. Not cached, because the reader is checking what the container that answers right now does.
 */
export const GET = async (_req: MedusaRequest, res: MedusaResponse) => {
  const redirect = webshopMailRedirect()
  res.setHeader("Cache-Control", "no-store")
  res.json({
    status: "ok",
    mail_redirect: {
      state: redirect.kind === "to" ? "on" : redirect.kind,
      addresses: webshopMailRedirectEntries(),
    },
    production_shop: isProductionShop(),
    mail_on: webshopMailState() === "on",
    started_at: new Date(Date.now() - process.uptime() * 1000).toISOString(),
  })
}
