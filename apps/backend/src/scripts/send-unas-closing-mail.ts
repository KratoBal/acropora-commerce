import { readFileSync } from "node:fs"

import { ExecArgs, type Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { WEBSHOP_MAIL_OUTBOX_MODULE } from "../modules/webshop-mail-outbox"
import { parseCustomerRows } from "../workflows/utils/customer-import/unas-customers"
import { inputArgument } from "../workflows/utils/order-payment/refund-measure"
import { applyClosing, closingRefusal, decodeClosingInput, planClosing } from "../workflows/utils/unas-lazy-password/closing"
import { sendBrevoMail } from "../workflows/utils/webshop-mail/brevo-transactional"
import { WEBSHOP_MAIL_FACTS_VERSION } from "../workflows/utils/webshop-mail/facts"
import { renderWithOs } from "../workflows/utils/webshop-mail/os-mail-render"
import { notifyUnasClosing, unasClosingReady } from "../workflows/utils/webshop-mail/unas-closing-mail"

/**
 * THE OLD SHOP'S CLOSING MAIL, ONCE, BEFORE THE SWITCH (V1 K6, slice 3; Balázs 2026-12-15). The rules are in
 * `workflows/utils/unas-lazy-password/closing.ts`. The rows file is the UNAS export's (`scripts/unas-customers-export.py`, made by
 * whoever holds the UNAS key; it holds names and addresses and never goes into the repo).
 *
 *   medusa exec ./src/scripts/send-unas-closing-mail.ts <base64 of {"mode":"plan","file":"/path/customers.json"}>      counts only
 *   medusa exec ./src/scripts/send-unas-closing-mail.ts <base64 of {"mode":"apply","file":"...","closes_at":"YYYY-MM-DD","confirm_count":N}>
 *
 * `apply` refuses when the mail cannot go (its switch, the OS renderer, Brevo's key and sender, the storefront's address) or when the
 * count is not the plan's. The count and the text are Balázs's to approve before it runs. Each mail Brevo took is recorded in the shop's
 * mail outbox, already sent, under its own key: a second run skips it. Output: `MEASURE-RESULT` lines, counts only; no address, no name.
 */
const out = (section: string, value: unknown) => console.log(`MEASURE-RESULT ${section} ${JSON.stringify(value)}`)

type OutboxService = {
  listWebshopMailOutboxes(filters: Record<string, unknown>): Promise<unknown[]>
  createWebshopMailOutboxes(data: Record<string, unknown>): Promise<unknown>
}

export default async function sendUnasClosingMail({ container, args }: ExecArgs) {
  const input = decodeClosingInput(inputArgument(args ?? []))
  let json: unknown
  try {
    json = JSON.parse(readFileSync(input.file, "utf8"))
  } catch {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "the rows file cannot be read or is not JSON")
  }
  const { rows, problems } = parseCustomerRows(json)
  const outbox = container.resolve<OutboxService>(WEBSHOP_MAIL_OUTBOX_MODULE)
  // any row under the key counts: a mail is never sent twice, whatever state its row is in
  const plan = await planClosing(rows, problems.length, async (key) => (await outbox.listWebshopMailOutboxes({ idempotency_key: key })).length > 0)
  const ready = unasClosingReady(process.env)
  out("plan", { ...plan.counts, ready: ready.sent ? "yes" : ready.reason })
  if (input.mode === "plan") return

  const refusal = closingRefusal(input, plan, ready.sent ? null : ready.reason)
  if (refusal) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, refusal)
  const deps = {
    logger: container.resolve<Logger>(ContainerRegistrationKeys.LOGGER),
    render: renderWithOs,
    send: (config: Parameters<typeof sendBrevoMail>[0], mail: Parameters<typeof sendBrevoMail>[1]) => sendBrevoMail(config, mail),
  }
  const results = await applyClosing(
    plan,
    input.closes_at,
    (row, closesAt) => notifyUnasClosing(deps, { unas_id: row.unas_id, to: row.email, name: row.name, closes_at: closesAt }),
    async (row, key, at) => {
      await outbox.createWebshopMailOutboxes({
        template: "unas-closing",
        facts: { closes_at: input.closes_at, sent_by: "brevo" },
        facts_version: WEBSHOP_MAIL_FACTS_VERSION,
        to: row.email,
        resource_id: `unas:${row.unas_id}`,
        idempotency_key: key,
        trigger_type: "unas-closing-brevo",
        attempts: 1,
        sent_at: at,
      })
    }
  )
  out("applied", results)
}
