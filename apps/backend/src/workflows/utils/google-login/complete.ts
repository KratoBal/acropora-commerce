/**
 * FINISHING A GOOGLE SIGN-IN: THE ACCOUNT, OR THE LINK TO THE ONE THAT EXISTS (card 28d69de0; the rules are acrobot's, 2026-12-14 07:59 and 08:01 UTC, not Balázs's).
 *
 * The storefront has just exchanged Google's code for a token (`/auth/customer/google/callback`), which names an AUTH IDENTITY with the Google provider identity and no customer yet. What this does with it:
 *
 *  - the identity is already tied to a customer: nothing to do (`already`);
 *  - an ACCOUNT with this email exists (`has_account`): the Google identity is TIED to it (`app_metadata.customer_id`), and the customer is told ("a fiókodhoz Google belépés kapcsolódott"). Google only ever gives a
 *    VERIFIED email (the provider refuses an unverified one itself), so the tie is by proof of the address;
 *  - a password identity of that customer which was NEVER VERIFIED (there is no verification record with `verified_at`) is REMOVED in the same step (pre-registration: someone else may have registered the owner's address with a
 *    password of their own; the real owner now holds the account, the squatter's password is gone, and a new one comes from the password reset). A VERIFIED password identity stays. Today the shop does NOT verify
 *    registration emails (no `authVerificationsPerActor`), so every password identity falls on the removing side; the day verification is switched on, the rule switches by itself, because it reads the records;
 *  - no ACCOUNT with this email: a new account is made ONLY when the caller says so (`create: true`: the visitor ticked the ÁSZF on the registration page; the sign-in page never creates one), else `no_account`.
 *    A GUEST record (a customer without an account, only orders) is NOT tied: the shop's own registration leaves it a separate record too and moves its loyalty points by the `customer.created` subscriber, which the new
 *    account fires here as well; the module's update does not take `has_account`; and an account made silently from a guest record would skip the ÁSZF acceptance a registration asks for.
 *
 * ONLY THE CUSTOMER'S OWN PASSWORD IDENTITY IS TOUCHED: the auth identity must carry that customer's id and no admin user id (an admin with the same email keeps his login). Nothing is guessed about the person: the name
 * comes from Google's own claims for a new account only.
 */
export type GoogleLoginStatus = "already" | "linked" | "created" | "no_account"

export type GoogleLoginResult = {
  status: GoogleLoginStatus
  customer_id: string | null
  /** An unverified password identity was removed with the link (the notice tells the customer how to set a new password). */
  password_removed: boolean
}

type AuthIdentity = {
  id: string
  app_metadata?: Record<string, unknown> | null
  user_metadata?: Record<string, unknown> | null
  provider_identities?: { id: string; provider: string; entity_id: string }[] | null
}

type Customer = {
  id: string
  email: string
  has_account?: boolean | null
  first_name?: string | null
  last_name?: string | null
}

export type GoogleLoginDeps = {
  retrieveAuthIdentity: (id: string) => Promise<AuthIdentity>
  updateAuthIdentity: (data: {
    id: string
    app_metadata: Record<string, unknown>
  }) => Promise<unknown>
  /** The password provider identities for this email, each with its auth identity. */
  listPasswordIdentities: (
    email: string
  ) => Promise<{ id: string; entity_id: string; auth_identity: AuthIdentity | null }[]>
  /** Is there a verification record with `verified_at` for this auth identity and entity (the stock auth module's own record). */
  isVerified: (authIdentityId: string, entityId: string) => Promise<boolean>
  deleteAuthIdentities: (ids: string[]) => Promise<unknown>
  listCustomersByEmail: (email: string) => Promise<Customer[]>
  createCustomerAccount: (input: {
    authIdentityId: string
    email: string
    first_name?: string
    last_name?: string
  }) => Promise<{ id: string }>
  /** The customer notice; never throws (a mail that cannot go does not undo the sign-in). */
  notifyLinked: (input: {
    customer_id: string
    email: string
    name: string | null
    password_removed: boolean
  }) => Promise<unknown>
}

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined

export const completeGoogleLogin = async (
  deps: GoogleLoginDeps,
  input: { authIdentityId: string; create: boolean }
): Promise<GoogleLoginResult> => {
  const identity = await deps.retrieveAuthIdentity(input.authIdentityId)

  // only a Google identity is finished here: a password token must not be able to tie itself to any customer by this route
  const google = identity.provider_identities?.find((p) => p.provider === "google")
  if (!google) {
    throw new GoogleLoginError("not_google", "The token does not belong to a Google identity.")
  }
  if (text(identity.app_metadata?.customer_id)) {
    return { status: "already", customer_id: String(identity.app_metadata!.customer_id), password_removed: false }
  }

  const email = text(identity.user_metadata?.email)?.toLowerCase()
  if (!email) {
    throw new GoogleLoginError("no_email", "Google gave no email address.")
  }

  const customers = await deps.listCustomersByEmail(email)
  // only an ACCOUNT counts; a guest record of the same address stays a separate record
  const customer = customers.find((c) => c.has_account) ?? null

  if (!customer) {
    if (!input.create) return { status: "no_account", customer_id: null, password_removed: false }
    const created = await deps.createCustomerAccount({
      authIdentityId: identity.id,
      email,
      first_name: text(identity.user_metadata?.given_name),
      last_name: text(identity.user_metadata?.family_name),
    })
    return { status: "created", customer_id: created.id, password_removed: false }
  }

  await deps.updateAuthIdentity({
    id: identity.id,
    app_metadata: { ...(identity.app_metadata ?? {}), customer_id: customer.id },
  })

  // the customer's own password identities that were never verified: removed
  const passwords = await deps.listPasswordIdentities(email)
  const toRemove: string[] = []
  for (const pw of passwords) {
    const ai = pw.auth_identity
    if (!ai || ai.id === identity.id) continue
    if (ai.app_metadata?.customer_id !== customer.id) continue
    if (text(ai.app_metadata?.user_id)) continue
    if (await deps.isVerified(ai.id, pw.entity_id)) continue
    toRemove.push(ai.id)
  }
  if (toRemove.length) await deps.deleteAuthIdentities(toRemove)

  await deps.notifyLinked({
    customer_id: customer.id,
    email,
    name:
      [customer.last_name, customer.first_name].filter(Boolean).join(" ").trim() || null,
    password_removed: toRemove.length > 0,
  })
  return { status: "linked", customer_id: customer.id, password_removed: toRemove.length > 0 }
}

export class GoogleLoginError extends Error {
  constructor(
    public readonly code: "not_google" | "no_email",
    message: string
  ) {
    super(message)
    this.name = "GoogleLoginError"
  }
}
