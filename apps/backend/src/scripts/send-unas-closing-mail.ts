import { readFileSync } from "node:fs"

import { ExecArgs, type Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { WEBSHOP_MAIL_OUTBOX_MODULE } from "../modules/webshop-mail-outbox"
import { parseCustomerRows } from "../workflows/utils/customer-import/unas-customers"
import { inputArgument } from "../workflows/utils/order-payment/refund-measure"
import { applyClosing, closingRefusal, decodeClosingInput, planClosing } from "../workflows/utils/unas-lazy-password/closing"
import { sendBrevoMail } from "../workflows/utils/webshop-mail/brevo-transactional"
import { renderWithOs } from "../workflows/utils/webshop-mail/os-mail-render"
import { TEST_MAIL_MODULE } from "../modules/test-mail"
import type { TestMailCollector, TestMailInput } from "../modules/test-mail/service"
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
 * count is not the plan's. The count and the text are Balázs's to approve before it runs. Each customer is RESERVED before the send
 * (`unas_closing_send`, unique by key; barracuda 74868): two runs never both send, and an unknown outcome is never sent again. Output:
 * `MEASURE-RESULT` lines, counts only; no address, no name.
 */
const out = (section: string, value: unknown) => console.log(`MEASURE-RESULT ${section} ${JSON.stringify(value)}`)

type OutboxService = {
  reserveUnasClosing(key: string): Promise<boolean>
  settleUnasClosing(key: string, outcome: "sent" | "uncertain" | "released"): Promise<boolean>
  unasClosingStates(): Promise<Map<string, string>>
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
  const plan = planClosing(rows, problems.length, await outbox.unasClosingStates())
  const ready = unasClosingReady(process.env)
  out("plan", {
    ...plan.counts,
    // of the row problems: a second row with an address already on a row (that address gets one mail, from its first row)
    duplicate_addresses: problems.filter((p) => p.reason === "the address is on two rows").length,
    ready: ready.sent ? "yes" : ready.reason,
  })
  if (input.mode === "plan") return

  const refusal = closingRefusal(input, plan, ready.sent ? null : ready.reason)
  if (refusal) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, refusal)
  const deps = {
    logger: container.resolve<Logger>(ContainerRegistrationKeys.LOGGER),
    render: renderWithOs,
    send: (config: Parameters<typeof sendBrevoMail>[0], mail: Parameters<typeof sendBrevoMail>[1]) => sendBrevoMail(config, mail),
    // a collecting test shop keeps the mail (task teszt-levelgyujto-commerce); resolved only then, the production shop has no collector
    collect: (mail: TestMailInput) => (container.resolve(TEST_MAIL_MODULE) as TestMailCollector).capture(mail),
  }
  const results = await applyClosing(
    plan,
    input.closes_at,
    (row, closesAt) => notifyUnasClosing(deps, { unas_id: row.unas_id, to: row.email, name: row.name, closes_at: closesAt }),
    { reserve: (key) => outbox.reserveUnasClosing(key), settle: (key, outcome) => outbox.settleUnasClosing(key, outcome) }
  )
  out("applied", results)
}
