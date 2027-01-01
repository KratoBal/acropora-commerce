import { MedusaError } from "@medusajs/framework/utils"

import { STOREFRONT_LOCALE_KEY } from "../order-locale"

/**
 * THE CUSTOMER DELETES THEIR OWN ACCOUNT ("Fiók törlése" on Fiókom; Balázs's mail text 4, 2026-12-17; the rules are acrobot's, 76148-76152).
 *
 * WHAT STAYS, AND WHY: the orders, each with its own e-mail, billing and shipping address, lines and payment. They back the invoice, and an
 * accounting document is kept for 8 years (Számv. tv. 169. §). The OS partner and the issued invoices stay for the same reason (the OS is told,
 * `notifyOs`, and marks its side). Nothing here touches an order.
 *
 * WHAT GOES: the sign-in (every auth identity of the customer: the password one and the Google one), the saved addresses, the account's own name,
 * e-mail, phone and metadata, the newsletter subscription, and the loyalty balance (it is forfeited, acrobot 76152: one `adjustment` row takes it
 * to zero, so the ledger says why). The customer row is anonymized, then soft-deleted: the orders keep a customer id that resolves, the row holds
 * no personal data, and the same e-mail can register again.
 *
 * AN AUTH IDENTITY THAT ALSO SIGNS IN AN ADMIN (`app_metadata.user_id`, the same e-mail as a shop user) is not deleted: only its tie to the
 * customer is removed, so the admin keeps the login.
 *
 * THE ORDER: the money first (the points), then the list, the addresses, the row, and the sign-in last, so a failure on the way leaves an account
 * that can still sign in and be deleted again. A REPEAT FINISHES IT (barracuda 76187, 1): the row is read with the soft-deleted ones, a row
 * already anonymized and soft-deleted is not written again, and the steps after it run. Its address is gone by then: such a repeat returns no
 * mail address (the deletion mail goes only from the first, complete reading).
 *
 * WHAT COUNTS AS A REPEAT is the anonymized row, not the soft-deleted one: a row can be soft-deleted for another reason (Medusa's own admin
 * delete, the import taken back) with the name and the address still on it. Such a row is anonymized like any other, by a statement that
 * reaches a soft-deleted row (`anonymizeDeleted`). When a LIVE account has the same address (the import run again after it was taken back),
 * only the old row is emptied: the newsletter, the sign-ins and the letter under that address are the live account's.
 *
 * A STAFF MEMBER DELETES AT THE CUSTOMER'S REQUEST through the same function (`POST /admin/customers/:id/delete-account`): only who is written
 * into the points' ledger differs (`accountDeletionDeps`).
 *
 * THE OS IS TOLD DURABLY (barracuda 76187, 2): the anonymized row carries `metadata.os_notified: false`, and only a successful notice sets it
 * true. A failed or skipped notice stays false, and the `account-deletion-os-notify` job sends it again until the OS has it, because a
 * withdrawn marketing consent must not be lost to a moment the OS was down.
 */
export type DeletionCustomer = {
  id: string
  /** soft-deleted already (a repeat after a failure on the way) */
  deleted: boolean
  email: string | null
  first_name: string | null
  last_name: string | null
  metadata?: Record<string, unknown> | null
  addresses: { id: string }[]
}

export type DeletionAuthIdentity = { id: string; app_metadata: Record<string, unknown> | null }

export type AccountDeletionDeps = {
  /** the customer, the soft-deleted ones included (a repeat after a failure on the way must find it) */
  customer(id: string): Promise<DeletionCustomer | null>
  /** every auth identity tied to the customer (`app_metadata.customer_id`) */
  authIdentitiesOf(customerId: string): Promise<DeletionAuthIdentity[]>
  updateAuthIdentity(id: string, appMetadata: Record<string, unknown>): Promise<void>
  deleteAuthIdentities(ids: string[]): Promise<void>
  /** is there an account under this address that is not deleted */
  liveAccountAt(email: string): Promise<boolean>
  /** password sign-ins under this address that belong to nobody: a sign-up or a placeholder that stopped half way */
  ownerlessAuthIdentitiesOf(email: string): Promise<string[]>
  loyaltyBalance(customerId: string): Promise<number>
  /** a negative `adjustment` row; `points` is negative */
  loyaltyForfeit(customerId: string, points: number, reason: string): Promise<void>
  unsubscribeNewsletter(email: string, now: Date): Promise<boolean>
  deleteAddresses(ids: string[]): Promise<void>
  anonymize(customerId: string, data: AnonymizedCustomer): Promise<void>
  /** the same for a row that is soft-deleted already, its addresses removed with it (the module reaches neither) */
  anonymizeDeleted(customerId: string, data: AnonymizedCustomer): Promise<void>
  softDelete(customerId: string): Promise<void>
  notifyOs(customerId: string): Promise<"sent" | "skipped" | "failed">
  /** the account's own mails in the outbox: address and facts emptied, the unsent ones discarded (`mail-scrub.ts`, A) */
  scrubAccountMails(customerId: string, now: Date): Promise<number>
  /** `metadata.os_notified: true` on the (soft-deleted) row, after the OS had the notice */
  markOsNotified(customerId: string, now: Date): Promise<void>
}

export type AnonymizedCustomer = {
  email: string
  first_name: null
  last_name: null
  phone: null
  company_name: null
  metadata: { account_deleted_at: string; os_notified: false }
}

export type AccountDeletionResult = {
  /** the row was anonymized before this call: its address is not known any more, so no mail can go */
  repeated: boolean
  /** an old, soft-deleted row was emptied whose address a live account has: nobody is told, nothing under the address was touched */
  liveAccount: boolean
  /** read BEFORE the deletion: the mail of the deletion goes here (the row no longer holds it) */
  email: string | null
  first_name: string | null
  last_name: string | null
  /** the language the account signed up in, read before the anonymizing write; null = Hungarian */
  language: string | null
  loyaltyForfeited: number
  newsletterLeft: boolean
  authIdentitiesDeleted: number
  authIdentitiesUnlinked: number
  /** the account's own outbox rows emptied (barracuda 76262) */
  mailsScrubbed: number
  os: "sent" | "skipped" | "failed"
}

export const LOYALTY_FORFEIT_REASON = "A vevő törölte a fiókját: a pontok a fiókkal együtt megszűntek."

/** The placeholder address of a deleted account: unique per customer, and never deliverable (`.invalid`, RFC 2606). */
export const deletedEmailOf = (customerId: string): string => `torolt-${customerId}@torolt.invalid`

/** The deletion has begun on this row before: it holds the placeholder address, which is written first. */
export const anonymizedBefore = (customer: Pick<DeletionCustomer, "id" | "email">): boolean =>
  customer.email === deletedEmailOf(customer.id)

/** Both are written: the address goes first and the metadata after it, so a stop between the two leaves only the first. */
const anonymizedWholly = (customer: DeletionCustomer): boolean =>
  anonymizedBefore(customer) && typeof customer.metadata?.account_deleted_at === "string"

export const deleteCustomerAccount = async (
  customerId: string,
  deps: AccountDeletionDeps,
  now: Date = new Date()
): Promise<AccountDeletionResult> => {
  const customer = await deps.customer(customerId)
  if (!customer) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Customer not found")
  // a repeat finds the placeholder, not the address: nothing to mail, nothing to unsubscribe by it
  const done = anonymizedBefore(customer)
  const stored = done ? null : customer.email?.trim() || null
  const liveAccount = customer.deleted && !!stored && (await deps.liveAccountAt(stored))
  const email = liveAccount ? null : stored
  const signedUpIn = done ? undefined : customer.metadata?.[STOREFRONT_LOCALE_KEY]
  const language = typeof signedUpIn === "string" ? signedUpIn : null
  // the parts, not a joined name: their order follows the mail's language, which the sender settles
  const first_name = done ? null : customer.first_name
  const last_name = done ? null : customer.last_name

  const balance = await deps.loyaltyBalance(customerId)
  if (balance > 0) await deps.loyaltyForfeit(customerId, -balance, LOYALTY_FORFEIT_REASON)

  const newsletterLeft = email ? await deps.unsubscribeNewsletter(email, now) : false

  const empty: AnonymizedCustomer = {
    email: deletedEmailOf(customerId),
    first_name: null,
    last_name: null,
    phone: null,
    company_name: null,
    metadata: { account_deleted_at: now.toISOString(), os_notified: false },
  }
  if (customer.deleted) {
    if (!anonymizedWholly(customer)) await deps.anonymizeDeleted(customerId, empty)
  } else {
    if (customer.addresses.length) await deps.deleteAddresses(customer.addresses.map((address) => address.id))
    if (!anonymizedWholly(customer)) await deps.anonymize(customerId, empty)
    await deps.softDelete(customerId)
  }
  const mailsScrubbed = await deps.scrubAccountMails(customerId, now)

  const identities = await deps.authIdentitiesOf(customerId)
  const shared = identities.filter((identity) => typeof identity.app_metadata?.user_id === "string" && identity.app_metadata.user_id)
  const own = identities.filter((identity) => !shared.includes(identity))
  // the auth module MERGES app_metadata into what is stored: a key left out stays, so the tie is cut by writing null
  for (const identity of shared) {
    await deps.updateAuthIdentity(identity.id, { ...identity.app_metadata, customer_id: null })
  }
  if (own.length) await deps.deleteAuthIdentities(own.map((identity) => identity.id))
  // one that belongs to nobody would keep the address, and refuse its owner's next sign-up
  const ownerless = email ? await deps.ownerlessAuthIdentitiesOf(email) : []
  if (ownerless.length) await deps.deleteAuthIdentities(ownerless)

  const os = await deps.notifyOs(customerId)
  if (os === "sent") await deps.markOsNotified(customerId, now)
  return {
    repeated: done,
    liveAccount,
    email,
    first_name,
    last_name,
    language,
    loyaltyForfeited: balance > 0 ? balance : 0,
    newsletterLeft,
    authIdentitiesDeleted: own.length + ownerless.length,
    authIdentitiesUnlinked: shared.length,
    mailsScrubbed,
    os,
  }
}
