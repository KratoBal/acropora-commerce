/**
 * FINISHING A GOOGLE SIGN-IN: THE ACCOUNT, OR THE LINK TO THE ONE THAT EXISTS (card 28d69de0; the rules are acrobot's, 2026-12-14 07:59 and 08:01 UTC, not Balázs's).
 *
 * The storefront has just exchanged Google's code for a token (`/auth/customer/google/callback`), which names an AUTH IDENTITY with the Google provider identity and no customer yet. What this does with it:
 *
 *  - the identity is already tied to a customer: nothing to do (`already`);
 *  - a customer with this email exists (an account, or a GUEST record that only has orders, which then becomes an account: `has_account`) and the address is under GOOGLE'S OWN AUTHORITY (gmail.com, googlemail.com): the Google identity is TIED to it (`app_metadata.customer_id`) at once, and the customer is told
 *    ("a fiókodhoz Google belépés kapcsolódott"). Google's `email_verified` proves a CURRENT mailbox only for those; for any other domain it means the address was verified ONCE (a former employee, the new owner of a lapsed domain), and the
 *    Medusa provider keeps neither the `hd` claim nor anything else to tell more (barracuda 71906, as on the ReefClub in October). So for any other address NOTHING is tied and nothing removed: a confirmation link goes to the address
 *    itself (`confirmation_sent`), and the tie, with the removal below, happens when the link is opened (`confirmGoogleLink`);
 *  - the password identity of a customer whose address was NEVER CONFIRMED by its owner (`addressConfirmed`) is REMOVED in the same step (pre-registration: someone else may have registered the owner's address with a
 *    password of their own; the real owner now holds the account, the squatter's password is gone, and a new one comes from the password reset). With a CONFIRMED address the password stays. The tie itself confirms the address
 *    (`confirmAddress`), so what waited for it (the store points, the bonuses, the welcome mail) comes with it;
 *  - no customer with this email: a new account is made ONLY when the caller says so (`create: true`: the visitor ticked the ÁSZF on the registration page; the sign-in page never creates one), else `no_account`.
 *    A guest record is tied like an account (acrobot 71908: gmail at once, any other domain after the link), so its orders and its loyalty points are the account's from then on.
 *
 * ONLY THE CUSTOMER'S OWN PASSWORD IDENTITY IS TOUCHED: the auth identity must carry that customer's id and no admin user id (an admin with the same email keeps his login). Nothing is guessed about the person: the name
 * comes from Google's own claims for a new account only.
 */
import { customerNameOf, type MailName } from "../webshop-mail/facts"

export type GoogleLoginStatus =
  | "already"
  | "linked"
  | "created"
  | "no_account"
  | "confirmation_sent"
  | "confirmation_unavailable"

/** The language the mails of a sign-in are written in: the storefront's (`hu` or `en`). */
export type GoogleLoginLocale = "hu" | "en"

export type GoogleLoginResult = {
  status: GoogleLoginStatus
  customer_id: string | null
  /** An unverified password identity was removed with the link (the notice tells the customer how to set a new password). */
  password_removed: boolean
  /**
   * Only with `no_account`: what Google told about the person, for the registration page to prefill (name editable, address shown). It goes to the bearer of the
   * identity's own token only, and nothing else is read from the claims for it.
   */
  profile?: { email: string; first_name: string | null; last_name: string | null }
}

/**
 * WHERE GOOGLE'S CLAIMS LIVE (Balázs's real sign-in, 2026-12-16 18:32 UTC: `complete` refused with `no_email`, the Google code exchange had worked). Medusa's Google provider stores the id_token's
 * claims (`email`, `given_name`, `family_name`, `name`, `picture`) as the `user_metadata` of the PROVIDER IDENTITY (`provider_identities[].user_metadata`, the provider's own record of the
 * person), NOT of the auth identity: an auth identity has `app_metadata` only (the types of `@medusajs/types`: `AuthIdentityDTO` has no `user_metadata`, `ProviderIdentityDTO` has). This
 * file read the auth identity's `user_metadata`, which is always empty, so no Google sign-in could ever pass `complete`; the unit tests passed because their fixture put the claims on the
 * auth identity, the shape the code expected, never the one Medusa makes.
 */
type ProviderIdentity = {
  id: string
  provider: string
  entity_id: string
  user_metadata?: Record<string, unknown> | null
}

type AuthIdentity = {
  id: string
  app_metadata?: Record<string, unknown> | null
  provider_identities?: ProviderIdentity[] | null
}

/** Google's claims about the person: the `user_metadata` of the Google provider identity (empty when there is none). */
const googleClaims = (identity: AuthIdentity): Record<string, unknown> =>
  identity.provider_identities?.find((p) => p.provider === "google")?.user_metadata ?? {}

type Customer = {
  id: string
  email: string
  has_account?: boolean | null
  first_name?: string | null
  last_name?: string | null
  metadata?: Record<string, unknown> | null
}

export type GoogleLoginDeps = {
  retrieveAuthIdentity: (id: string) => Promise<AuthIdentity>
  updateAuthIdentity: (data: {
    id: string
    app_metadata: Record<string, unknown>
  }) => Promise<unknown>
  /** The auth identities tied to this customer that sign in with a password, whatever spelling of the address they stand under. */
  listPasswordIdentitiesOf: (customerId: string) => Promise<Pick<AuthIdentity, "id" | "app_metadata">[]>
  /** Has the owner of the account's address confirmed it (the one rule of the shop, known-address.ts). */
  isAddressConfirmed: (customer: Customer) => Promise<boolean>
  /** The address is confirmed by this sign-in; `takesOver`: what an unconfirmed account's opener typed into it is removed (settle-address.ts). */
  confirmAddress: (customerId: string, options: { takesOver: boolean }) => Promise<unknown>
  deleteAuthIdentities: (ids: string[]) => Promise<unknown>
  listCustomersByEmail: (email: string) => Promise<Customer[]>
  /** A guest record becomes an account (`has_account`). */
  markHasAccount: (customerId: string) => Promise<unknown>
  createCustomerAccount: (input: {
    authIdentityId: string
    email: string
    first_name?: string
    last_name?: string
    /** the storefront's language of the registration: the account's later mails are written in it */
    locale: GoogleLoginLocale
    /** Google is the authority over this address (gmail): the account starts with its address confirmed */
    address_confirmed: boolean
  }) => Promise<{ id: string }>
  /** The mail with the confirmation link to the address; `true` when it was handed over for sending, `false` when it could not be (never throws). */
  sendLinkConfirmation: (input: {
    authIdentityId: string
    customer_id: string
    /** the Google address: what the token names, and what the confirmation re-checks against the identity */
    email: string
    /** where the mail goes: the ACCOUNT's stored address (barracuda 73985: the account's owner confirms, not the Google account's) */
    to: string
    name: MailName
    locale: GoogleLoginLocale
  }) => Promise<boolean>
  /** The customer notice; never throws (a mail that cannot go does not undo the sign-in). */
  notifyLinked: (input: {
    /** the Google auth identity that was tied: one notice per tie */
    authIdentityId: string
    customer_id: string
    /** where the notice goes: the account's stored address */
    email: string
    name: MailName
    password_removed: boolean
    locale: GoogleLoginLocale
  }) => Promise<unknown>
}

/** The addresses Google itself is the authority of: its `email_verified` proves a CURRENT mailbox only for these. */
const GOOGLE_AUTHORITY_DOMAINS = ["gmail.com", "googlemail.com"]
export const isGoogleAuthority = (email: string): boolean => {
  const at = email.lastIndexOf("@")
  return at > 0 && GOOGLE_AUTHORITY_DOMAINS.includes(email.slice(at + 1).toLowerCase())
}

/** The account's name, in the order of the language the mail is finally written in. */
const displayName =
  (customer: Customer): MailName =>
  (locale) =>
    customerNameOf(customer, locale)

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined

/**
 * A customer the old shop had BLOCKED (`metadata.unas_blocked`, the K6 import) gets no Google identity tied to it, by neither path
 * and by no mail: the password ways are closed the same way (`unas-lazy-password`). The sentence does not say why.
 */
const refuseBlocked = (customers: Customer[]): void => {
  if (customers.some((c) => c.metadata?.unas_blocked === true))
    throw new GoogleLoginError("no_account", "No account can be signed in for this address.")
}

export const completeGoogleLogin = async (
  deps: GoogleLoginDeps,
  input: {
    authIdentityId: string
    create: boolean
    locale?: GoogleLoginLocale
    /** the registration page's name fields (prefilled from Google, editable): used only when the account is made here */
    names?: { first_name?: string; last_name?: string }
  }
): Promise<GoogleLoginResult> => {
  const locale = input.locale ?? "hu"
  const identity = await deps.retrieveAuthIdentity(input.authIdentityId)

  // only a Google identity is finished here: a password token must not be able to tie itself to any customer by this route
  const google = identity.provider_identities?.find((p) => p.provider === "google")
  if (!google) {
    throw new GoogleLoginError("not_google", "The token does not belong to a Google identity.")
  }
  if (text(identity.app_metadata?.customer_id)) {
    return { status: "already", customer_id: String(identity.app_metadata!.customer_id), password_removed: false }
  }

  const claims = googleClaims(identity)
  const email = text(claims.email)?.toLowerCase()
  if (!email) {
    throw new GoogleLoginError("no_email", "Google gave no email address.")
  }

  const customers = await deps.listCustomersByEmail(email)
  refuseBlocked(customers)
  // an account before a guest record, when the address has both
  const customer = customers.find((c) => c.has_account) ?? customers[0] ?? null

  if (!customer) {
    if (!input.create) {
      return {
        status: "no_account",
        customer_id: null,
        password_removed: false,
        profile: {
          email,
          first_name: text(claims.given_name) ?? null,
          last_name: text(claims.family_name) ?? null,
        },
      }
    }
    const created = await deps.createCustomerAccount({
      authIdentityId: identity.id,
      email,
      first_name: text(input.names?.first_name) ?? text(claims.given_name),
      last_name: text(input.names?.last_name) ?? text(claims.family_name),
      locale,
      address_confirmed: isGoogleAuthority(email),
    })
    return { status: "created", customer_id: created.id, password_removed: false }
  }

  if (!isGoogleAuthority(email)) {
    const sent = await deps.sendLinkConfirmation({
      authIdentityId: identity.id,
      customer_id: customer.id,
      email,
      to: customer.email,
      name: displayName(customer),
      locale,
    })
    return {
      status: sent ? "confirmation_sent" : "confirmation_unavailable",
      customer_id: null,
      password_removed: false,
    }
  }

  return tieToAccount(deps, identity, customer, locale)
}

/**
 * The tie, the removal of the customer's never-verified password identities, and the notice: the one place all of it happens.
 *
 * THE TIE COMES LAST of the writes: it is what makes the next sign-in answer `already`, so a run that stops before it is simply done again
 * by the next sign-in, while one that stopped after it would not. The passwords are found BY THE CUSTOMER, not by the address.
 */
const tieToAccount = async (
  deps: GoogleLoginDeps,
  identity: AuthIdentity,
  customer: Customer,
  locale: GoogleLoginLocale
): Promise<GoogleLoginResult> => {
  // asked before the mark below is written: it is about whoever set the password
  const toRemove = (await deps.isAddressConfirmed(customer))
    ? []
    : (await deps.listPasswordIdentitiesOf(customer.id)).filter(
        // an identity that also signs in an admin is not the customer's to remove
        (own) => own.id !== identity.id && !text(own.app_metadata?.user_id)
      )
  if (toRemove.length) await deps.deleteAuthIdentities(toRemove.map(({ id }) => id))
  if (!customer.has_account) await deps.markHasAccount(customer.id)
  // the address is its owner's: the mark, and what waited for it (settle-address.ts)
  await deps.confirmAddress(customer.id, { takesOver: customer.has_account === true })
  await deps.updateAuthIdentity({
    id: identity.id,
    app_metadata: { ...(identity.app_metadata ?? {}), customer_id: customer.id },
  })

  await deps.notifyLinked({
    authIdentityId: identity.id,
    customer_id: customer.id,
    email: customer.email,
    name: displayName(customer),
    password_removed: toRemove.length > 0,
    locale,
  })
  return { status: "linked", customer_id: customer.id, password_removed: toRemove.length > 0 }
}

/**
 * THE LINK OF THE CONFIRMATION MAIL WAS OPENED: the tie happens now, from what the token names, re-read. The identity must still be an untied Google identity whose address is the token's, and the customer still that one with that
 * address; anything else (already tied, the account gone or changed) is `already` or an error, never a tie on the token's say-so alone.
 */
export const confirmGoogleLink = async (
  deps: GoogleLoginDeps,
  payload: { authIdentityId: string; customerId: string; email: string },
  locale: GoogleLoginLocale = "hu"
): Promise<GoogleLoginResult> => {
  const identity = await deps.retrieveAuthIdentity(payload.authIdentityId)
  if (!identity.provider_identities?.some((p) => p.provider === "google")) {
    throw new GoogleLoginError("not_google", "The token does not belong to a Google identity.")
  }
  if (text(identity.app_metadata?.customer_id)) {
    return { status: "already", customer_id: String(identity.app_metadata!.customer_id), password_removed: false }
  }
  const email = text(googleClaims(identity).email)?.toLowerCase()
  if (!email || email !== payload.email.toLowerCase()) {
    throw new GoogleLoginError("no_email", "The address of the token and of the Google identity differ.")
  }
  const customers = await deps.listCustomersByEmail(email)
  refuseBlocked(customers)
  const customer = customers.find((c) => c.id === payload.customerId)
  if (!customer) {
    throw new GoogleLoginError("no_account", "The account of the token no longer exists.")
  }
  return tieToAccount(deps, identity, customer, locale)
}

export class GoogleLoginError extends Error {
  constructor(
    public readonly code: "not_google" | "no_email" | "no_account",
    message: string
  ) {
    super(message)
    this.name = "GoogleLoginError"
  }
}
