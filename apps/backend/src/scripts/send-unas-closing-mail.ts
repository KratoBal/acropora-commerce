import { ExecArgs } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"

import { lazyPasswordDeps } from "../workflows/utils/unas-lazy-password/deps"
import { type ClosingCandidate, applyClosing, closingRefusal, decodeClosingInput, planClosing } from "../workflows/utils/unas-lazy-password/closing"
import { unasLazyPasswordOn } from "../workflows/utils/unas-lazy-password/lazy-password"
import { inputArgument } from "../workflows/utils/order-payment/refund-measure"
import { notifyUnasClosing, unasClosingMailOn } from "../workflows/utils/webshop-mail/unas-closing-mail"

/**
 * THE OLD SHOP'S CLOSING MAIL, ONCE (V1 K6, slice 3). The rules are in `workflows/utils/unas-lazy-password/closing.ts`.
 *
 *   medusa exec ./src/scripts/send-unas-closing-mail.ts                       the plan (the default): counts only
 *   medusa exec ./src/scripts/send-unas-closing-mail.ts <base64 of {"mode":"apply","closes_at":"YYYY-MM-DD","confirm_count":N}>
 *
 * `apply` refuses with the lazy transfer on, with the mail switch off, or when the count is not the plan's. The count and the text are
 * Balázs's or Luca's to approve before it runs (barracuda 74709). Output: `MEASURE-RESULT` lines, counts only; no address, no name.
 */
const out = (section: string, value: unknown) => console.log(`MEASURE-RESULT ${section} ${JSON.stringify(value)}`)
const PAGE = 500

export default async function sendUnasClosingMail({ container, args }: ExecArgs) {
  const input = decodeClosingInput(inputArgument(args ?? []))
  const customers = container.resolve(Modules.CUSTOMER)
  const imported: ClosingCandidate[] = []
  for (let skip = 0; ; skip += PAGE) {
    const page = (await customers.listCustomers(
      { has_account: true },
      { select: ["id", "email", "first_name", "last_name", "metadata"], take: PAGE, skip, order: { id: "ASC" } }
    )) as unknown as { id: string; email: string | null; first_name: string | null; last_name: string | null; metadata: Record<string, unknown> | null }[]
    for (const c of page)
      if (c.email && typeof c.metadata?.unas_customer_id === "string")
        imported.push({
          id: c.id,
          email: c.email,
          name: [c.last_name, c.first_name].filter(Boolean).join(" ").trim() || null,
          metadata: c.metadata,
        })
    if (page.length < PAGE) break
  }
  const deps = lazyPasswordDeps(container)
  const plan = await planClosing(imported, deps.passwordIdentity)
  out("plan", { ...plan.counts, lazy_switch_on: unasLazyPasswordOn(process.env), mail_switch_on: unasClosingMailOn(process.env) })
  if (input.mode === "plan") return

  const refusal = closingRefusal(input, plan, unasLazyPasswordOn(process.env), unasClosingMailOn(process.env))
  if (refusal) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, refusal)
  const results = await applyClosing(
    plan,
    input.closes_at,
    (c, closesAt) => notifyUnasClosing(container, { customer_id: c.id, to: c.email, name: c.name, language: "hu", closes_at: closesAt }),
    async (c, at) => {
      await customers.updateCustomers(c.id, { metadata: { ...c.metadata, unas_closing_mail_at: at.toISOString() } })
    }
  )
  out("applied", results)
}
