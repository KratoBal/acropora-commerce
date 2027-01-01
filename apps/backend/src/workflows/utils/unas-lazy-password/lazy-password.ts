import { randomBytes } from "node:crypto"

/**
 * THE LAZY PASSWORD TRANSFER (V1 K6, slice 2; decision 3195; plan agents/nautilus/tervek/vevo-migracio-terv-2026-12-15.md v3, barracuda
 * APPROVE 74714). The UNAS customers come over without a password (slice 1, #1094); while the UNAS lives, the FIRST sign-in with the old
 * password moves it over: the OS asks the UNAS (`POST integrations/webshop-unas-login/check`, no UNAS key here, acrobot 74707), and a
 * yes saves the typed password with the shop's own hashing, so the stock sign-in in the same request succeeds.
 *
 * Only an IMPORTED customer (an account with `metadata.unas_customer_id`) is touched, and its address is used LOWER-CASED (the import
 * stores it so, the stock identity lookup is exact: the request's address is rewritten for such a customer only). Barracuda 74709:
 *   - it runs UNDER the sign-in attempt limit (`signInAttempts` counts every try per address, a failed check included);
 *   - the UNAS username is the STORED `unas_username`, never what was typed;
 *   - a blocked customer (`unas_blocked`) never takes this path.
 * The two other doors an imported customer needs, while it has no password identity:
 *   - SIGN-UP is refused with a sentence (the stock sign-up would fail later on the existing account, or leave an identity that blocks
 *     the transfer);
 *   - FORGOTTEN PASSWORD: an identity with an unusable random password (32 bytes, CSPRNG, never logged) is made, marked as a
 *     placeholder, so the stock reset mails its link; a later right old password still replaces it.
 *
 * AN IDENTITY WITH NOBODY BEHIND IT is neither a password nor a refusal. Deleting a customer on Medusa's own admin page can leave the password
 * identity and only untie it; loaded again, the customer would set a new password and still not get in. Such an identity is deleted and
 * the customer gets a NEW one, as at the first time. It is never tied to the customer: nothing that belonged to it may become the customer's.
 *
 * AN ACCOUNT WITHOUT A PASSWORD (made or tied by Google) gets one the same way, from the forgotten password's letter, once its owner has
 * confirmed the address. A sign-up with that address is refused at the start, confirmed or not: it could only leave an identity behind that
 * nobody gets in with.
 */

export type ImportedCustomer = {
  id: string
  unas_username: string | null
  blocked: boolean
  metadata: Record<string, unknown>
}

export type LazyPasswordDeps = {
  /** The imported account with this (lowercase) address, or null. */
  importedCustomer(emailLower: string): Promise<ImportedCustomer | null>
  /** The account of this address when it was not imported, and whether its owner has confirmed the address (known-address.ts). */
  ownAccount(emailLower: string): Promise<{ id: string; confirmed: boolean } | null>
  /**
   * The emailpass identity for this exact address: null, or whether it is STILL the forgotten-password placeholder (its password
   * hash unchanged since it was made: a new password the customer set through the reset mail ends that, see deps.ts). `ownerless`:
   * nobody signs in with it, no living customer and no other actor.
   */
  passwordIdentity(entityId: string): Promise<{ id: string; placeholder: boolean; ownerless: boolean } | null>
  /** The OS's answer; throws when the OS or the UNAS cannot answer. */
  checkUnas(username: string, password: string): Promise<boolean>
  /** A new emailpass identity bound to the customer (`app_metadata.customer_id`), optionally marked as the placeholder. */
  createIdentity(entityId: string, password: string, customerId: string, placeholder: boolean): Promise<void>
  /** The placeholder's password replaced, and its mark removed. */
  replacePlaceholder(entityId: string, password: string, customerId: string): Promise<void>
  /** By the identity's own id, not by the address: another request may have made the customer's new one meanwhile. */
  deleteIdentity(id: string): Promise<void>
  markTransferred(customer: ImportedCustomer, at: Date): Promise<void>
}

export type LazyOutcome =
  | "not_imported"
  | "off"
  | "blocked"
  | "has_password"
  | "unavailable"
  | "invalid"
  | "transferred"

export const unasLazyPasswordOn = (env: NodeJS.ProcessEnv): boolean => (env.ACROPORA_UNAS_LAZY_PASSWORD ?? "").trim() === "on"
export const importedSignUpRefusal = (env: NodeJS.ProcessEnv): string =>
  unasLazyPasswordOn(env) ? IMPORTED_SIGN_UP_REFUSAL : IMPORTED_SIGN_UP_REFUSAL_SWITCHED_OFF

/**
 * Before the stock sign-in: the address to hand on (lowercase for an imported customer) and what happened. Never throws on the OS's
 * failure: the stock sign-in then answers as it would ("invalid credentials").
 */
export const lazySignIn = async (
  deps: LazyPasswordDeps,
  body: { email: string; password: string },
  switchOn: boolean,
  now: Date = new Date()
): Promise<{ email: string; outcome: LazyOutcome }> => {
  const lower = body.email.trim().toLowerCase()
  const customer = await deps.importedCustomer(lower)
  if (!customer) return { email: body.email, outcome: "not_imported" }
  if (!switchOn) return { email: lower, outcome: "off" }
  if (customer.blocked) return { email: lower, outcome: "blocked" }
  const identity = await deps.passwordIdentity(lower)
  if (identity && !identity.placeholder && !identity.ownerless) return { email: lower, outcome: "has_password" }
  let valid: boolean
  try {
    valid = await deps.checkUnas(customer.unas_username ?? lower, body.password)
  } catch {
    return { email: lower, outcome: "unavailable" }
  }
  if (!valid) return { email: lower, outcome: "invalid" }
  if (identity?.ownerless) await deps.deleteIdentity(identity.id)
  if (identity && !identity.ownerless) await deps.replacePlaceholder(lower, body.password, customer.id)
  else await deps.createIdentity(lower, body.password, customer.id, false)
  await deps.markTransferred(customer, now)
  return { email: lower, outcome: "transferred" }
}

/** The sign-up: refused for an imported customer's address (whatever its letter case), with the sentence that says what to do. */
export const IMPORTED_SIGN_UP_REFUSAL =
  "Ezzel a címmel már van fiókod a régi webáruházunkból. Lépj be a régi jelszavaddal, vagy kérj új jelszót az „Elfelejtett jelszó” linkkel."
/** The same with the transfer switched off: the old password no longer signs in, so only the new-password way is named. */
export const IMPORTED_SIGN_UP_REFUSAL_SWITCHED_OFF =
  "Ezzel a címmel már van fiókod a régi webáruházunkból. Kérj új jelszót az „Elfelejtett jelszó” oldalon."

export const signUpRefused = async (deps: Pick<LazyPasswordDeps, "importedCustomer">, email: string): Promise<boolean> =>
  !!(await deps.importedCustomer(email.trim().toLowerCase()))

/** A sign-up with the address of an account that has no password of its own; one that has is answered by the stock route. */
export const accountWithoutPassword = async (
  deps: Pick<LazyPasswordDeps, "ownAccount" | "passwordIdentity">,
  email: string
): Promise<boolean> => {
  const lower = email.trim().toLowerCase()
  if (!(await deps.ownAccount(lower))) return false
  const identity = await deps.passwordIdentity(lower)
  return !identity || identity.ownerless
}

/** The forgotten password: a placeholder identity for an imported or a confirmed customer without one, so the stock reset has something to mail for. */
export const preparePasswordReset = async (
  deps: Pick<LazyPasswordDeps, "importedCustomer" | "ownAccount" | "passwordIdentity" | "createIdentity" | "deleteIdentity">,
  identifier: string,
  random: () => string = () => randomBytes(32).toString("base64url")
): Promise<"not_known" | "blocked" | "has_identity" | "placeholder_made"> => {
  const lower = identifier.trim().toLowerCase()
  const imported = await deps.importedCustomer(lower)
  if (imported?.blocked) return "blocked"
  const own = imported ? null : await deps.ownAccount(lower)
  const customer = imported ?? (own?.confirmed ? own : null)
  if (!customer) return "not_known"
  const identity = await deps.passwordIdentity(lower)
  if (identity && !identity.ownerless) return "has_identity"
  if (identity) await deps.deleteIdentity(identity.id)
  await deps.createIdentity(lower, random(), customer.id, true)
  return "placeholder_made"
}
