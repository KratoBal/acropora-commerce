import { MedusaError } from "@medusajs/framework/utils"

import { nameOf } from "../webshop-mail/account-mails"
import { decodeScriptInput } from "./closing"

/**
 * THE PASSWORD SETUP MAIL BEFORE THE UNAS IS TERMINATED (Balázs, 2026-12-13; plan agents/nautilus/tervek/vevo-migracio-terv-2026-12-15.md
 * section 4). To every imported customer who has never got into the new shop, once.
 *
 * THE MAIL CARRIES NO TOKEN AND THE RUN MAKES NO IDENTITY, unlike the plan's first shape. Medusa's reset link lives a fixed 15
 * minutes, so a link sent to everybody would be dead for most of them. The mail links to the forgot-password page instead, and the
 * stock reset route already makes the missing identity of an imported customer (`preparePasswordReset`).
 *
 * WHO HAS GOT IN: an identity that is not a placeholder, of any provider, tied to the account (a Google sign-in is one) or made for its
 * address; or the lazy transfer's own mark on the customer. A placeholder alone (a reset asked for and never finished) has not,
 * nor has an identity nobody signs in with (lazy-password.ts).
 */
export type SetupAccount = {
  id: string
  email: string | null
  first_name: string | null
  last_name: string | null
  metadata: Record<string, unknown> | null
}

export type SetupIdentity = { provider: string; entity_id: string; customer_id: string | null; placeholder: boolean; ownerless: boolean }

export type SetupRecipient = { unas_id: string; to: string; name: string | null }

export type SetupPlan = {
  eligible: SetupRecipient[]
  counts: {
    imported: number
    eligible: number
    blocked: number
    has_login: number
    /** the forgot-password page would do nothing for it: no address, not stored lowercase, or two imported accounts on one address */
    unreachable: number
    already_mailed: number
    uncertain: number
  }
}

export const setupKeyOf = (recipient: Pick<SetupRecipient, "unas_id">) => `unas-password-setup:unas:${recipient.unas_id}`

/** `accounts`: the shop's accounts (`has_account`). `states`: each key's recorded state, as in `planClosing`. */
export const planPasswordSetup = (
  accounts: SetupAccount[],
  identities: SetupIdentity[],
  states: Map<string, string>
): SetupPlan => {
  const usable = identities.filter((i) => !i.placeholder && !i.ownerless)
  const signedInCustomers = new Set(usable.map((i) => i.customer_id).filter(Boolean))
  const passwordAddresses = new Set(usable.filter((i) => i.provider === "emailpass").map((i) => i.entity_id.toLowerCase()))

  const imported = accounts.filter((a) => typeof a.metadata?.unas_customer_id === "string")
  const perAddress = new Map<string, number>()
  for (const account of imported) perAddress.set(account.email ?? "", (perAddress.get(account.email ?? "") ?? 0) + 1)

  const counts = { imported: imported.length, eligible: 0, blocked: 0, has_login: 0, unreachable: 0, already_mailed: 0, uncertain: 0 }
  const eligible: SetupRecipient[] = []
  for (const account of imported) {
    const email = account.email ?? ""
    if (account.metadata?.unas_blocked === true) {
      counts.blocked++
      continue
    }
    if (
      signedInCustomers.has(account.id) ||
      passwordAddresses.has(email.toLowerCase()) ||
      account.metadata?.unas_password_transferred_at
    ) {
      counts.has_login++
      continue
    }
    if (!email || email !== email.toLowerCase() || perAddress.get(email) !== 1) {
      counts.unreachable++
      continue
    }
    const recipient = { unas_id: account.metadata!.unas_customer_id as string, to: email, name: nameOf(account) }
    const state = states.get(setupKeyOf(recipient))
    if (state === "sent") {
      counts.already_mailed++
      continue
    }
    if (state !== undefined) {
      counts.uncertain++
      continue
    }
    eligible.push(recipient)
    counts.eligible++
  }
  return { eligible, counts }
}

export type SetupInput = { mode: "plan" } | { mode: "apply"; confirm_count: number }

export const decodeSetupInput = (raw: string | null): SetupInput => {
  const o = decodeScriptInput(raw, '{"mode":"plan"}')
  const mode = o.mode ?? "plan"
  if (mode === "plan") return { mode }
  if (mode !== "apply") throw new MedusaError(MedusaError.Types.INVALID_DATA, "mode must be plan or apply")
  if (!Number.isInteger(o.confirm_count))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "apply needs confirm_count: the plan's eligible count")
  return { mode, confirm_count: o.confirm_count as number }
}

/**
 * Why `apply` must not send, or null. While the lazy transfer is on, the old password still works and there is nothing to set up
 * (the plan's condition: the mail goes after the switch is off). And the letter is worth nothing if the reset mail it sends the
 * customer to does not go.
 */
export const setupRefusal = (
  input: Extract<SetupInput, { mode: "apply" }>,
  plan: SetupPlan,
  notReady: string | null,
  lazyTransferOn: boolean,
  resetMailBlock: string | null
): string | null => {
  if (lazyTransferOn) return "the lazy password transfer is still on (ACROPORA_UNAS_LAZY_PASSWORD): nothing is sent"
  if (notReady) return `the mail cannot go now (${notReady}): nothing is sent`
  if (resetMailBlock) return `the password-reset mail would not go (${resetMailBlock}): nothing is sent`
  if (input.confirm_count !== plan.counts.eligible)
    return `the confirmation does not repeat the plan (eligible ${plan.counts.eligible})`
  return null
}
