import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { parseOrderLocale, type OrderLocale } from "../order-locale"
import { deliverShopMail } from "./deliver"
import { mailEventEnabledForTemplate } from "./events"
import type { CustomerFacts, CustomerFactsAddress } from "./facts"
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
  | { sent: false; reason: "switch_off" | "mail_off" | "os_renderer_off" | "no_storefront_url" | "no_account" | "queued" | "failed" }

type CustomerRow = {
  id: string
  email: string | null
  first_name?: string | null
  last_name?: string | null
  phone?: string | null
  has_account?: boolean | null
  addresses?: AddressRow[] | null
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
}

const CUSTOMER_SELECT = ["id", "email", "first_name", "last_name", "phone", "has_account"]
const ADDRESS_RELATION = ["addresses"]

/** The customer's name as the invoice writes it: family name first (`customerNameOf`). Null with neither part. */
const nameOf = (row: { first_name?: string | null; last_name?: string | null }): string | null =>
  [row.last_name, row.first_name]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ") || null

const countryName = (code: string | null | undefined): string | null => {
  const iso = code?.trim().toUpperCase()
  if (!iso) return null
  try {
    return new Intl.DisplayNames(["hu"], { type: "region" }).of(iso) ?? iso
  } catch {
    return iso
  }
}

const clean = (value: string | null | undefined): string | null => value?.trim() || null

const addressFacts = (row: AddressRow | undefined): CustomerFactsAddress | null => {
  const line1 = [clean(row?.address_1), clean(row?.address_2)].filter(Boolean).join(" ")
  if (!row || !line1) return null
  const taxId = row.metadata?.["tax_id"]
  return {
    name: nameOf(row),
    company: clean(row.company),
    tax_id: typeof taxId === "string" ? clean(taxId) : null,
    line1,
    postal_code: clean(row.postal_code) ?? "",
    city: clean(row.city) ?? "",
    country: countryName(row.country_code),
  }
}

/** What the registration and the data-change mails show: the contact, and the default billing and shipping address when the account has them. */
export const customerFactsOf = (row: CustomerRow): CustomerFacts => {
  const addresses = row.addresses ?? []
  return {
    name: nameOf(row),
    email: row.email?.trim() ?? "",
    phone: clean(row.phone),
    billing: addressFacts(addresses.find((address) => address.is_default_billing)),
    shipping: addressFacts(addresses.find((address) => address.is_default_shipping)),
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
 * caller names one AND the English mails are on (like every mail).
 */
const sendAccountMail = async (
  container: MedusaContainer,
  input: {
    template: "customer-registered" | "customer-updated" | "password-changed" | "newsletter-unsubscribed" | "customer-deleted"
    to: string
    name: string | null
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
    common: { customer_name: input.name, order_created_at: null, locale, order_view_url: null },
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
    return await sendAccountMail(
      container,
      {
        template: "customer-registered",
        to: account.email!.trim(),
        name: nameOf(account),
        resourceId: account.id,
        idempotencyKey: `customer-registered:${account.id}`,
        facts: () => ({
          customer: customerFactsOf(account),
          loyalty_points: input.loyalty_points && input.loyalty_points > 0 ? Math.round(input.loyalty_points) : null,
        }),
      },
      env
    )
  } catch (error) {
    warnFailed(container, "customer registration", input.customer_id, error)
    return { sent: false, reason: "failed" }
  }
}

export const FORGOT_PASSWORD_PAGE = "elfelejtett-jelszo"

/**
 * THE PASSWORD-CHANGED NOTICE: the account's password stands changed (the signed-in change, or a finished reset). `changed_at` makes the
 * key: every change is its own mail, and the same change never goes twice.
 */
export const notifyPasswordChanged = async (
  container: MedusaContainer,
  input: { email: string; changed_at: number },
  env: NodeJS.ProcessEnv = process.env
): Promise<AccountMailResult> => {
  try {
    const account = await loadAccountByEmail(container, input.email)
    if (!account) return { sent: false, reason: "no_account" }
    return await sendAccountMail(
      container,
      {
        template: "password-changed",
        to: account.email!.trim(),
        name: nameOf(account),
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
  input: { customer_id: string; email: string | null; name: string | null },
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
        name: clean(input.name),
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
