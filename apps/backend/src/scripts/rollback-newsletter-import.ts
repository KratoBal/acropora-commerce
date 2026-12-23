import { ExecArgs } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"

import { NEWSLETTER_MODULE } from "../modules/newsletter"
import { BrevoClient, brevoClientConfig } from "../modules/newsletter/brevo-client"
import type NewsletterModuleService from "../modules/newsletter/service"
import { IMPORT_CONSENT_VERSION, IMPORT_SOURCE } from "../workflows/utils/newsletter-import/mailchimp-export"
import {
  type TakebackDeps,
  type TakebackRow,
  type TakebackSync,
  applyTakeback,
  decodeTakebackInput,
  planTakeback,
} from "../workflows/utils/newsletter-import/takeback"
import { inputArgument } from "../workflows/utils/order-payment/refund-measure"

/**
 * THE NEWSLETTER LOAD TAKEN BACK (`import-newsletter-mailchimp.ts`). The rules are in `workflows/utils/newsletter-import/takeback.ts`.
 *
 *   medusa exec ./src/scripts/rollback-newsletter-import.ts <base64 of the JSON below>
 *
 *   {"mode":"plan"}                        nothing is written: to_delete, left (always kept), changed
 *   {"mode":"apply","confirm_delete":N}    takes the sent addresses off the Brevo list and soft-deletes the to_delete rows
 *
 * Output: `MEASURE-RESULT` lines with counts only; no address and no name.
 */
const out = (section: string, value: unknown) => {
  console.log(`MEASURE-RESULT ${section} ${JSON.stringify(value)}`)
}

const PAGE = 500

export default async function rollbackNewsletterImport({ container, args }: ExecArgs) {
  const input = decodeTakebackInput(inputArgument(args ?? []))
  const newsletter = container.resolve<NewsletterModuleService>(NEWSLETTER_MODULE)
  const config = brevoClientConfig(process.env)
  const client = config ? new BrevoClient(config) : null

  const deps: TakebackDeps = {
    async imported() {
      const rows: TakebackRow[] = []
      for (let skip = 0; ; skip += PAGE) {
        const page = (await newsletter.listNewsletterSubscribers(
          { source: IMPORT_SOURCE },
          { take: PAGE, skip, order: { id: "ASC" } }
        )) as unknown as TakebackRow[]
        rows.push(...page)
        if (page.length < PAGE) return rows
      }
    },
    async syncs(ids) {
      const rows: TakebackSync[] = []
      for (let i = 0; i < ids.length; i += PAGE) {
        rows.push(
          ...((await newsletter.listNewsletterBrevoSyncs({ subscriber_id: ids.slice(i, i + PAGE) }, { take: PAGE })) as unknown as TakebackSync[])
        )
      }
      return rows
    },
    removeFromList: client ? (email) => client.removeFromList(email) : null,
    async remove(subscriberId, syncId) {
      const gone = await newsletter.softDeleteIfStillConfirmed(subscriberId, { source: IMPORT_SOURCE, consent_version: IMPORT_CONSENT_VERSION })
      if (gone && syncId) await newsletter.softDeleteNewsletterBrevoSyncs([syncId])
      return gone
    },
    mark: (subscriberId) => newsletter.markForBrevoSync(subscriberId),
  }

  out("brevo", { configured: client !== null })
  if (input.mode === "plan") {
    out("plan", planTakeback(await deps.imported()).counts)
    return
  }
  const result = await applyTakeback(input, deps)
  if ("refused" in result) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `refused: ${result.refused}`)
  out("applied", result)
}
