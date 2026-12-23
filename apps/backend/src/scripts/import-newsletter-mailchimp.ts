import { readFileSync } from "node:fs"
import { join } from "node:path"

import { ExecArgs } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"

import { NEWSLETTER_MODULE } from "../modules/newsletter"
import { newNewsletterToken } from "../modules/newsletter/double-opt-in"
import type NewsletterModuleService from "../modules/newsletter/service"
import {
  MAILCHIMP_FILES,
  type ExistingRow,
  IMPORT_SOURCE,
  type MailchimpFile,
  applyNewsletterImport,
  applyRefusal,
  decodeImportInput,
  planNewsletterImport,
} from "../workflows/utils/newsletter-import/mailchimp-export"
import { inputArgument } from "../workflows/utils/order-payment/refund-measure"

/**
 * THE MAILCHIMP NEWSLETTER LIST INTO THE SHOP'S TABLE, ONCE (card 33d257e5, task commerce-brevo-s3). The rules are in
 * `workflows/utils/newsletter-import/mailchimp-export.ts`.
 *
 *   medusa exec ./src/scripts/import-newsletter-mailchimp.ts <base64 of the JSON below>
 *
 *   {"mode":"plan","dir":"/path/hirlevel-export"}        nothing is written (the default mode): counts, and the problems masked
 *   {"mode":"apply","dir":"/path/hirlevel-export","confirm_confirmed":N,"confirm_unsubscribed":M[,"confirm_left":L][,"sync_on_ack":true]}
 *                                                        writes what the plan said: N confirmed and M unsubscribed rows, and L
 *                                                        leavings onto rows loaded earlier (the plan's `left_since`)
 *
 * Run it again with a FRESH export before the opening: whoever left the old list since the load is taken off. The way back is
 * `rollback-newsletter-import.ts`.
 *
 * The folder holds Mailchimp's export (subscribed.csv, cleaned.csv, unsubscribed.csv, nonsubscribed.csv). The script talks to no
 * other system; but the CONFIRMED rows it writes are marked for the Brevo copy, so with ACROPORA_BREVO_SYNC on they reach Brevo
 * within a minute: `apply` then refuses unless `sync_on_ack` is true. Which shop and which Brevo list it runs against is a decision
 * made before it runs (acrobot 74610), not something this script can tell. Output: `MEASURE-RESULT` lines with counts; an address
 * only masked (first letter and domain); a name, a full address or a file's content is never printed.
 */
const out = (section: string, value: unknown) => {
  console.log(`MEASURE-RESULT ${section} ${JSON.stringify(value)}`)
}

const BATCH = 100

export default async function importNewsletterMailchimp({ container, args }: ExecArgs) {
  const input = decodeImportInput(inputArgument(args ?? []))
  const files: Partial<Record<MailchimpFile, string>> = {}
  const missing: string[] = []
  for (const name of Object.keys(MAILCHIMP_FILES) as MailchimpFile[]) {
    try {
      files[name] = readFileSync(join(input.dir, name), "utf8")
    } catch {
      missing.push(name)
      out("file-missing", { file: name })
    }
  }
  if (!files["subscribed.csv"]) throw new MedusaError(MedusaError.Types.INVALID_DATA, "subscribed.csv cannot be read")

  const newsletter = container.resolve<NewsletterModuleService>(NEWSLETTER_MODULE)
  const emails = new Set<string>()
  const probe = planNewsletterImport(files, new Map())
  for (const row of probe.create) emails.add(row.email)
  const existing = new Map<string, ExistingRow>()
  const list = [...emails]
  for (let i = 0; i < list.length; i += BATCH) {
    const found = (await newsletter.listNewsletterSubscribers(
      { email: list.slice(i, i + BATCH) },
      { take: BATCH }
    )) as unknown as (ExistingRow & { email: string })[]
    for (const row of found) existing.set(row.email, row)
  }
  const plan = planNewsletterImport(files, existing)
  const syncOn = (process.env.ACROPORA_BREVO_SYNC ?? "").trim() === "on"
  // loaded earlier and still confirmed, but in none of this export's files: nothing is done with them, the operator is told
  let notInExport = 0
  for (let skip = 0; ; skip += BATCH) {
    const loaded = (await newsletter.listNewsletterSubscribers(
      { source: IMPORT_SOURCE, status: "confirmed" },
      { take: BATCH, skip, order: { id: "ASC" } }
    )) as unknown as { email: string }[]
    notInExport += loaded.filter((row) => !emails.has(row.email)).length
    if (loaded.length < BATCH) break
  }
  out("plan", { ...plan.counts, not_in_export: notInExport, brevo_sync_on: syncOn })
  out("problems", plan.problems)
  if (input.mode === "plan") return

  const refusal = applyRefusal(input, plan, syncOn, missing)
  if (refusal) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, refusal)
  const done = await applyNewsletterImport(newsletter as never, plan.create, newNewsletterToken, plan.leave)
  out("applied", done)
}
