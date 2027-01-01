import { createHash } from "node:crypto"

import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { ADDRESS_TOKEN_DAYS, signAddressToken } from "../customer-address/address-token"
import { addressKnown } from "../customer-address/known-address"
import { usableLinkSecret } from "../google-login/link-token"
import { parseOrderLocale, STOREFRONT_LOCALE_KEY, type OrderLocale } from "../order-locale"
import { deliverShopMail } from "./deliver"
import { mailEventEnabledForTemplate } from "./events"
import { customerNameOf, mailName, type CustomerFacts, type CustomerFactsAddress, type MailName } from "./facts"
import { storefrontPageUrl } from "./order-view-url"
import { webshopMailEnglish, webshopMailRenderer } from "./os-mail-render"
import type { MailRenderFacts } from "./outbox-delivery"
import type { MailToSend } from "./prepare"
import { operationsOrSkip } from "./send"

/**
 * THE ACCOUNT'S MAILS (card cdb171a9; Balázs's UNAS "Értesítések" table, acrobot's order 2026-12-17): the registration, the password
 * changed, the newsletter left (the data-change mail is `customer-updated-mail.ts`).
 *
 * THE OS RENDERS THEM AND NOTHING ELSE DOES (Balázs, 2026-10-05: the OS renders, the shop sends, no built-in fallback mail): the shop
 * sends the facts, the text is the OS's template of the same name. They go only through the OS renderer, and each has its per-event
 * switch (`events.ts`). NONE THROWS: the registration, the password change and the leaving are done before the mail is tried, so a
 * mail that cannot go (the OS down, a switch off) changes nothing for the visitor; the log says the customer's id and the error kind,
 * never an address, a name or a token.
 */
export type AccountMailResult =
  | { sent: true }
  | { sent: false; reason: "switch_off" | "mail_off" | "os_renderer_off" | "no_storefront_url" | "no_account" | "address_not_known" | "no_secret" | "queued" | "failed" }

type CustomerRow = {
  id: string
  email: string | null
  first_name?: string | null
  last_name?: string | null
  phone?: string | null
  has_account?: boolean | null
  addresses?: AddressRow[] | null
  metadata?: Record<string, unknown> | null
}

type AddressRow = {
  first_name?: string | null
  last_name?: string | null
  company?: string | null
  address_1?: string | null
  address_2?: string | null
  city?: string | null
  postal_code?: string | null
  country_code?: string | null
  is_default_billing?: boolean | null
  is_default_shipping?: boolean | null
  metadata?: Record<string, unknown> | null
}

type CustomerService = {
  retrieveCustomer: (id: string, config: { select: string[]; relations?: string[] }) => Promise<CustomerRow>
  listCustomers: (
    filters: { email: string; has_account?: boolean },
    config: { take: number; select: string[]; relations?: string[] }
  ) => Promise<CustomerRow[]>
  updateCustomers: (id: string, data: { metadata: Record<string, unknown> }) => Promise<unknown>
}

const CUSTOMER_SELECT = ["id", "email", "first_name", "last_name", "phone", "has_account", "metadata"]
const ADDRESS_RELATION = ["addresses"]

/** The customer's name in the order of the mail's language (`customerNameOf`). Null with neither part. */
export const nameOf = (row: { first_name?: string | null; last_name?: string | null }, locale: OrderLocale = "hu"): string | null =>
  customerNameOf(row, locale)

/**
 * THE LANGUAGE AN ACCOUNT SIGNED UP IN (`metadata.storefront_locale`, written at registration). An account without it (every one made
 * before this, and every imported one) is Hungarian, as it was.
 */
export const languageOf = (row: { metadata?: Record<string, unknown> | null }): string | null => {
  const value = row.metadata?.[STOREFRONT_LOCALE_KEY]
  return typeof value === "string" ? value : null
}

const countryName = (code: string | null | undefined, locale: OrderLocale): string | null => {
  const iso = code?.trim().toUpperCase()
  if (!iso) return null
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(iso) ?? iso
  } catch {
    return iso
  }
}

const clean = (value: string | null | undefined): string | null => value?.trim() || null

const addressFacts = (row: AddressRow | undefined, locale: OrderLocale): CustomerFactsAddress | null => {
  const line1 = [clean(row?.address_1), clean(row?.address_2)].filter(Boolean).join(" ")
  if (!row || !line1) return null
  const taxId = row.metadata?.["tax_id"]
  return {
    name: nameOf(row, locale),
    company: clean(row.company),
    tax_id: typeof taxId === "string" ? clean(taxId) : null,
    line1,
    postal_code: clean(row.postal_code) ?? "",
    city: clean(row.city) ?? "",
    country: countryName(row.country_code, locale),
  }
}

/** What the registration and the data-change mails show: the contact, and the default billing and shipping address when the account has them. */
export const customerFactsOf = (row: CustomerRow, locale: OrderLocale = "hu"): CustomerFacts => {
  const addresses = row.addresses ?? []
  return {
    name: nameOf(row, locale),
    email: row.email?.trim() ?? "",
    phone: clean(row.phone),
    billing: addressFacts(addresses.find((address) => address.is_default_billing), locale),
    shipping: addressFacts(addresses.find((address) => address.is_default_shipping), locale),
  }
}

const customersOf = (container: MedusaContainer) => container.resolve<CustomerService>(Modules.CUSTOMER)

/** The account with its addresses, or null when the id is not an ACCOUNT (a guest checkout's record has no sign-in, and mailing it would be spam). */
export const loadAccount = async (container: MedusaContainer, customerId: string): Promise<CustomerRow | null> => {
  const row = await customersOf(container).retrieveCustomer(customerId, { select: CUSTOMER_SELECT, relations: ADDRESS_RELATION })
  return row.has_account === true && row.email?.trim() ? row : null
}

/** The account with this address (the password routes know the address, not the id). */
export const loadAccountByEmail = async (container: MedusaContainer, email: string): Promise<CustomerRow | null> => {
  const [row] = await customersOf(container).listCustomers(
    { email: email.trim().toLowerCase(), has_account: true },
    { take: 1, select: CUSTOMER_SELECT }
  )
  return row?.email?.trim() ? row : null
}

type Prepared = { locale: OrderLocale; page: (path: string) => string | null }

/**
 * The shared gate and the shared send: the event's switch, the mail's own on/off, the OS renderer. The language is Hungarian unless the
 * caller names one (`languageOf` the account) AND the English mails are on (like every mail).
 */
const sendAccountMail = async (
  container: MedusaContainer,
  input: {
    template: "customer-registered" | "customer-updated" | "password-changed" | "newsletter-unsubscribed" | "customer-deleted" | "address-confirm"
    to: string
    name: MailName
    language?: string | null
    resourceId: string
    idempotencyKey: string
    facts: (prepared: Prepared) => Record<string, unknown> | null
  },
  env: NodeJS.ProcessEnv
): Promise<AccountMailResult> => {
  if (!(await mailEventEnabledForTemplate(container, input.template, env))) return { sent: false, reason: "switch_off" }
  if (!operationsOrSkip(env)) return { sent: false, reason: "mail_off" }
  if (webshopMailRenderer(env) !== "os") return { sent: false, reason: "os_renderer_off" }
  const locale = (input.language && webshopMailEnglish(env) && parseOrderLocale(input.language)) || "hu"
  const facts = input.facts({ locale, page: (path) => storefrontPageUrl(env, locale, path) })
  if (!facts) return { sent: false, reason: "no_storefront_url" }

  const render = { template: input.template, facts } as MailRenderFacts
  const mail: MailToSend & { render: MailRenderFacts } = {
    to: input.to,
    template: input.template,
    idempotency_key: input.idempotencyKey,
    resource_id: input.resourceId,
    // never sent as it is: the OS renders the text, and the renderer switch is checked above
    content: { subject: "", text: "", html: "" },
    render,
    common: { customer_name: mailName(input.name, locale), order_created_at: null, locale, order_view_url: null },
  }
  const delivery = await deliverShopMail(container, mail, env)
  return delivery.sent ? { sent: true } : { sent: false, reason: "queued" }
}

const warnFailed = (container: MedusaContainer, what: string, id: string, error: unknown) => {
  try {
    container
      .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      .warn(`${what} for ${id}: the mail was not sent (${(error as Error)?.name ?? "error"})`)
  } catch {
    // no logger: nothing to say it to
  }
}

/**
 * THE REGISTRATION MAIL (Balázs's UNAS text 1). `loyaltyPoints` is what the registration REALLY credited (the bonus outcome's points,
 * null when nothing was credited: off, already paid, a failure): the mail never promises points the account does not have. One mail per
 * account (the key is the account's id).
 */
export const notifyCustomerRegistered = async (
  container: MedusaContainer,
  input: { customer_id: string; loyalty_points: number | null },
  env: NodeJS.ProcessEnv = process.env
): Promise<AccountMailResult> => {
  try {
    const account = await loadAccount(container, input.customer_id)
    if (!account) return { sent: false, reason: "no_account" }
    const result = await sendAccountMail(
      container,
      {
        template: "customer-registered",
        to: account.email!.trim(),
        name: (locale) => nameOf(account, locale),
        language: languageOf(account),
        resourceId: account.id,
        idempotencyKey: `customer-registered:${account.id}`,
        facts: ({ locale }) => ({
          customer: customerFactsOf(account, locale),
          loyalty_points: input.loyalty_points && input.loyalty_points > 0 ? Math.round(input.loyalty_points) : null,
        }),
      },
      env
    )
    // the data the welcome showed is the baseline of the data-change mail (below): the first real change is compared with it
    await storeMailDataHash(container, account.id, mailDataHash(customerFactsOf(account))).catch(() => undefined)
    return result
  } catch (error) {
    warnFailed(container, "customer registration", input.customer_id, error)
    return { sent: false, reason: "failed" }
  }
}

/** The storefront's page of the address confirmation (the signed token in the query). */
export const ADDRESS_CONFIRM_PAGE = "email-megerosites"

/**
 * THE ADDRESS CONFIRMATION (task megerositett-cim): the one mail an account gets before its address is confirmed. IT MAY REACH SOMEBODY WHO
 * NEVER HEARD OF THE SHOP, so it holds the link, its lifetime, and nothing that was typed into the sign-up: no name, no data (the OS's facts
 * parser drops a name too). `request` makes the key: each asking is its own mail. How often it may be asked is the caller's question
 * (`request-confirmation.ts`). NO SWITCH OF ITS OWN: without it an account can never get its points.
 */
export const notifyAddressConfirm = async (
  container: MedusaContainer,
  input: { customer_id: string; request: string },
  env: NodeJS.ProcessEnv = process.env
): Promise<AccountMailResult> => {
  try {
    const account = await loadAccount(container, input.customer_id)
    if (!account) return { sent: false, reason: "no_account" }
    const secret = shopSecret(container)
    if (!usableLinkSecret(secret)) return { sent: false, reason: "no_secret" }
    const email = account.email!.trim()
    const token = signAddressToken({ customerId: account.id, email: email.toLowerCase() }, secret)
    return await sendAccountMail(
      container,
      {
        template: "address-confirm",
        to: email,
        name: null,
        language: languageOf(account),
        resourceId: account.id,
        idempotencyKey: `address-confirm:${account.id}:${input.request}`,
        facts: ({ page }) => {
          const url = page(ADDRESS_CONFIRM_PAGE)
          return url ? { confirm_url: `${url}?token=${encodeURIComponent(token)}`, valid_days: ADDRESS_TOKEN_DAYS } : null
        },
      },
      env
    )
  } catch (error) {
    warnFailed(container, "address confirmation", input.customer_id, error)
    return { sent: false, reason: "failed" }
  }
}

const shopSecret = (container: MedusaContainer): string =>
  (container.resolve(ContainerRegistrationKeys.CONFIG_MODULE) as { projectConfig: { http: { jwtSecret?: string } } }).projectConfig.http
    .jwtSecret ?? ""

export const FORGOT_PASSWORD_PAGE = "elfelejtett-jelszo"

/**
 * THE PASSWORD-CHANGED NOTICE: the account's password stands changed (the signed-in change, or a finished reset). `changed_at` makes the
 * key: every change is its own mail, and the same change never goes twice.
 */
export const notifyPasswordChanged = async (
  container: MedusaContainer,
  /** `language`: the one the change was asked for in; without it the account's own */
  input: { email: string; changed_at: number; language?: string | null },
  env: NodeJS.ProcessEnv = process.env
): Promise<AccountMailResult> => {
  try {
    const account = await loadAccountByEmail(container, input.email)
    if (!account) return { sent: false, reason: "no_account" }
    // an address nobody confirmed gets the confirmation mail and nothing else (a finished reset has confirmed it by now)
    if (!(await addressKnown(container, account))) return { sent: false, reason: "address_not_known" }
    return await sendAccountMail(
      container,
      {
        template: "password-changed",
        to: account.email!.trim(),
        name: (locale) => nameOf(account, locale),
        language: input.language || languageOf(account),
        resourceId: account.id,
        idempotencyKey: `password-changed:${account.id}:${input.changed_at}`,
        facts: ({ page }) => {
          const forgot = page(FORGOT_PASSWORD_PAGE)
          return forgot ? { forgot_password_url: forgot } : null
        },
      },
      env
    )
  } catch (error) {
    warnFailed(container, "password change", "an account", error)
    return { sent: false, reason: "failed" }
  }
}

/**
 * THE LEAVING'S CONFIRMATION (Balázs's UNAS text 10). `row_id` is the newsletter row; `left_at` makes the key (a row that comes back and
 * leaves again is a second leaving, and its own mail).
 */
export const notifyNewsletterUnsubscribed = async (
  container: MedusaContainer,
  input: { row_id: string; email: string; name: string | null; language: string | null; left_at: number },
  env: NodeJS.ProcessEnv = process.env
): Promise<AccountMailResult> => {
  try {
    return await sendAccountMail(
      container,
      {
        template: "newsletter-unsubscribed",
        to: input.email.trim(),
        name: clean(input.name),
        language: input.language,
        resourceId: input.row_id,
        idempotencyKey: `newsletter-unsubscribed:${input.row_id}:${input.left_at}`,
        facts: () => ({}),
      },
      env
    )
  } catch (error) {
    warnFailed(container, "newsletter leaving", input.row_id, error)
    return { sent: false, reason: "failed" }
  }
}

/**
 * THE ACCOUNT WAS DELETED (Balázs's UNAS text 4, "Vásárló törlése vásárló által"; commerce #1153). The row holds no address after the
 * deletion, so the caller passes the address and the name it read BEFORE (`deleteCustomerAccount`'s result); a repeat of a stopped deletion
 * has neither and mails nothing. One mail per account (the key is the account's id).
 */
export const notifyCustomerDeleted = async (
  container: MedusaContainer,
  input: { customer_id: string; email: string | null; name: MailName; language?: string | null },
  env: NodeJS.ProcessEnv = process.env
): Promise<AccountMailResult> => {
  try {
    const to = input.email?.trim()
    if (!to) return { sent: false, reason: "no_account" }
    return await sendAccountMail(
      container,
      {
        template: "customer-deleted",
        to,
        name: (locale) => clean(mailName(input.name, locale)),
        language: input.language,
        resourceId: input.customer_id,
        idempotencyKey: `customer-deleted:${input.customer_id}`,
        facts: () => ({}),
      },
      env
    )
  } catch (error) {
    warnFailed(container, "account deletion", input.customer_id, error)
    return { sent: false, reason: "failed" }
  }
}

/**
 * THE DATA-CHANGE MAIL (Balázs's UNAS text 2) AND ITS BASELINE. The customer's data changes under many hands (the profile form, the address
 * forms, the cookie consent, the ÁSZF record, the UNAS import, a Google tie), and every one of them can fire `customer.updated`. A mail per event
 * would tell a customer "your data was updated" when only a cookie choice was saved. So the mail goes only when what the mail SHOWS changed:
 * a short hash of the shown data (the contact and the two default addresses) is kept in the customer's metadata (`mail_data_hash`),
 * and compared at every event.
 *  - the same hash: nothing changed that the mail would show; nothing goes (the write of the hash below fires the event once more, and this
 *    is how that second event ends);
 *  - NO hash yet (every account before this shipped, and a customer whose registration mail has not written it): the hash is written and no
 *    mail goes. That costs a pre-existing customer ONE silent first change, and spares every one of them a false mail on the first event;
 *  - a different hash: the mail goes, then the hash is written. The key carries the transition and the day, so one change is never mailed twice even if two
 *    events race, and a change back (A to B to A) is a change of its own.
 * A mail that cannot go because a switch is off (the event, the mail, the renderer) still moves the baseline: switching the event on later does not
 * send the changes of the time it was off.
 */
export const MAIL_DATA_HASH_KEY = "mail_data_hash"

export const mailDataHash = (customer: CustomerFacts): string =>
  createHash("sha256").update(JSON.stringify(customer)).digest("hex").slice(0, 16)

const storeMailDataHash = async (container: MedusaContainer, customerId: string, hash: string): Promise<void> => {
  await customersOf(container).updateCustomers(customerId, { metadata: { [MAIL_DATA_HASH_KEY]: hash } })
}

export type CustomerUpdatedResult = AccountMailResult | { sent: false; reason: "unchanged" | "baseline" }

export const notifyCustomerUpdated = async (
  container: MedusaContainer,
  input: { customer_id: string },
  env: NodeJS.ProcessEnv = process.env
): Promise<CustomerUpdatedResult> => {
  try {
    const account = await loadAccount(container, input.customer_id)
    if (!account) return { sent: false, reason: "no_account" }
    const customer = customerFactsOf(account)
    const hash = mailDataHash(customer)
    const stored = account.metadata?.[MAIL_DATA_HASH_KEY]
    if (stored === hash) return { sent: false, reason: "unchanged" }
    if (typeof stored !== "string") {
      await storeMailDataHash(container, account.id, hash)
      return { sent: false, reason: "baseline" }
    }
    // nobody has confirmed that the address belongs to the account's holder: what they type must not be mailed to it; the baseline still moves
    if (!(await addressKnown(container, account))) {
      await storeMailDataHash(container, account.id, hash)
      return { sent: false, reason: "address_not_known" }
    }
    const result = await sendAccountMail(
      container,
      {
        template: "customer-updated",
        to: account.email!.trim(),
        name: (locale) => nameOf(account, locale),
        language: languageOf(account),
        resourceId: account.id,
        // the key names the TRANSITION (from the stored hash to this one) and the day: A to B and back to A is a second change and goes, while two events of the one change
        // (a race, a redelivery) are the same key and go once
        idempotencyKey: `customer-updated:${account.id}:${stored}:${hash}:${new Date().toISOString().slice(0, 10)}`,
        // the hash above is over the Hungarian facts whatever the language, so a stored baseline stays comparable
        facts: ({ locale }) => ({ customer: customerFactsOf(account, locale) }),
      },
      env
    )
    await storeMailDataHash(container, account.id, hash)
    return result
  } catch (error) {
    warnFailed(container, "customer data change", input.customer_id, error)
    return { sent: false, reason: "failed" }
  }
}
