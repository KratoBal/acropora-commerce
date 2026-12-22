import { ExecArgs, type Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { TEST_MAIL_MODULE } from "../modules/test-mail"
import type { TestMailCollector, TestMailInput } from "../modules/test-mail/service"
import { WEBSHOP_MAIL_OUTBOX_MODULE } from "../modules/webshop-mail-outbox"
import { inputArgument } from "../workflows/utils/order-payment/refund-measure"
import { sendReserved } from "../workflows/utils/unas-lazy-password/closing"
import { unasLazyPasswordOn } from "../workflows/utils/unas-lazy-password/lazy-password"
import { decodeSetupInput, planPasswordSetup, setupKeyOf, setupRefusal } from "../workflows/utils/unas-lazy-password/password-setup"
import { readSetupWorld } from "../workflows/utils/unas-lazy-password/password-setup-deps"
import { sendBrevoMail } from "../workflows/utils/webshop-mail/brevo-transactional"
import { renderWithOs } from "../workflows/utils/webshop-mail/os-mail-render"
import { passwordResetMailBlock } from "../workflows/utils/webshop-mail/password-reset-mail"
import { notifyUnasPasswordSetup, unasPasswordSetupReady } from "../workflows/utils/webshop-mail/unas-password-setup-mail"

/**
 * THE PASSWORD SETUP MAIL, BEFORE THE UNAS IS TERMINATED (Balázs 2026-12-13). Who gets it and why it carries no link of its own:
 * `workflows/utils/unas-lazy-password/password-setup.ts`.
 *
 *   medusa exec ./src/scripts/send-unas-password-setup-mail.ts <base64 of {"mode":"plan"}>                        counts only
 *   medusa exec ./src/scripts/send-unas-password-setup-mail.ts <base64 of {"mode":"apply","confirm_count":N}>
 *
 * `apply` refuses while the lazy password transfer is on, when the mail cannot go, when the password-reset mail it sends the
 * customer to would not go, or when the count is not the plan's. The count and
 * the text are approved by a person before it runs. Each customer is RESERVED before the send (`unas_closing_send`, its own key), so
 * a run that stopped is run again with the new plan's count: whoever got it does not get it again. Output: `MEASURE-RESULT` lines,
 * counts only; no address, no name.
 */
const out = (section: string, value: unknown) => console.log(`MEASURE-RESULT ${section} ${JSON.stringify(value)}`)

type OutboxService = {
  reserveUnasClosing(key: string): Promise<boolean>
  settleUnasClosing(key: string, outcome: "sent" | "uncertain" | "released"): Promise<boolean>
  unasClosingStates(): Promise<Map<string, string>>
}

export default async function sendUnasPasswordSetupMail({ container, args }: ExecArgs) {
  const input = decodeSetupInput(inputArgument(args ?? []))
  const outbox = container.resolve<OutboxService>(WEBSHOP_MAIL_OUTBOX_MODULE)
  const { accounts, identities } = await readSetupWorld(container)
  const plan = planPasswordSetup(accounts, identities, await outbox.unasClosingStates())
  const ready = unasPasswordSetupReady(process.env)
  const lazyOn = unasLazyPasswordOn(process.env)
  const resetBlock = await passwordResetMailBlock(container, process.env)
  out("plan", { ...plan.counts, lazy_transfer: lazyOn ? "on" : "off", ready: ready.sent ? "yes" : ready.reason, reset_mail: resetBlock ?? "yes" })
  if (input.mode === "plan") return

  const refusal = setupRefusal(input, plan, ready.sent ? null : ready.reason, lazyOn, resetBlock)
  if (refusal) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, refusal)
  const deps = {
    logger: container.resolve<Logger>(ContainerRegistrationKeys.LOGGER),
    render: renderWithOs,
    send: (config: Parameters<typeof sendBrevoMail>[0], mail: Parameters<typeof sendBrevoMail>[1]) => sendBrevoMail(config, mail),
    // a collecting test shop keeps the mail; resolved only then, the production shop has no collector
    collect: (mail: TestMailInput) => (container.resolve(TEST_MAIL_MODULE) as TestMailCollector).capture(mail),
  }
  const results = await sendReserved(plan.eligible, setupKeyOf, (recipient) => notifyUnasPasswordSetup(deps, recipient), {
    reserve: (key) => outbox.reserveUnasClosing(key),
    settle: (key, outcome) => outbox.settleUnasClosing(key, outcome),
  })
  out("applied", results)
}
