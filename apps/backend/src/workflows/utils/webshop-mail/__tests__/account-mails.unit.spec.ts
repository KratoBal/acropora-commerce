import customerDataChangedMail, { config as changedConfig } from "../../../../subscribers/customer-data-changed-mail"
import {
  MAIL_DATA_HASH_KEY,
  customerFactsOf,
  mailDataHash,
  notifyCustomerUpdated,
  notifyCustomerRegistered,
  notifyCustomerDeleted,
  notifyNewsletterUnsubscribed,
  notifyPasswordChanged,
  notifyAddressConfirm,
} from "../account-mails"
import { verifyAddressToken } from "../../customer-address/address-token"

const deliverShopMail = jest.fn()
jest.mock("../deliver", () => ({ deliverShopMail: (...args: unknown[]) => deliverShopMail(...args) }))
const eventEnabled = jest.fn()
jest.mock("../events", () => ({ mailEventEnabledForTemplate: (...args: unknown[]) => eventEnabled(...args) }))

/*
  WHAT TURNS THIS RED (card cdb171a9; Balázs's UNAS texts 1 and 10 and the password notice). A welcome mail to a guest checkout's record (no account); a welcome that
  promises points the bonus did not credit (a repeat, a switch off, a failure); the data block without the default billing and shipping address, or with a
  second address of the customer in it; a tax number lost from the billing address; the mail going without the OS renderer or with the mail switch off
  or the event off; the notice without the forgot-password page (no storefront address: no mail, not a broken link); a failure thrown instead of a result, or a log
  line with an address in it; the leaving mail without the row's language; the same registration mailed twice (the key).
*/
const ON = {
  ACROPORA_SHOP_ENV: "production",
  ACROPORA_WEBSHOP_MAIL: "on",
  GMAIL_WEBSHOP_CLIENT_ID: "a",
  GMAIL_WEBSHOP_CLIENT_SECRET: "b",
  GMAIL_WEBSHOP_REFRESH_TOKEN: "c",
  ACROPORA_WEBSHOP_MAIL_RENDERER: "os",
  ACROPORA_STOREFRONT_URL: "https://shop.example.test",
} as NodeJS.ProcessEnv

const account = (over: Record<string, unknown> = {}) => ({
  id: "cus_1",
  email: "marta@example.hu",
  first_name: "Márta",
  last_name: "Kiss",
  phone: "+36 20 123 4567",
  has_account: true,
  addresses: [
    {
      first_name: "Márta",
      last_name: "Kiss",
      company: "Minta Kft.",
      address_1: "Minta utca 12.",
      city: "Budapest",
      postal_code: "1111",
      country_code: "hu",
      is_default_billing: true,
      is_default_shipping: false,
      metadata: { tax_id: "12345678-1-42" },
    },
    {
      first_name: "Márta",
      last_name: "Kiss",
      address_1: "Szállító tér 3.",
      city: "Szeged",
      postal_code: "6720",
      country_code: "hu",
      is_default_billing: false,
      is_default_shipping: true,
      metadata: null,
    },
    {
      first_name: "Más",
      last_name: "Cím",
      address_1: "Harmadik út 1.",
      city: "Pécs",
      postal_code: "7621",
      country_code: "hu",
      is_default_billing: false,
      is_default_shipping: false,
    },
  ],
  ...over,
  // the address is confirmed unless the test says otherwise
  metadata: over.metadata === null ? null : { acropora_verified_email: "marta@example.hu", ...(over.metadata as object | undefined) },
})

const customers = { retrieveCustomer: jest.fn(), listCustomers: jest.fn(), updateCustomers: jest.fn(), listCustomerAddresses: jest.fn() }
const warnings: string[] = []
const SECRET = { value: "s".repeat(40) }
const container = {
  resolve: (key: string) =>
    key === "customer"
      ? customers
      : key === "auth"
        ? { listProviderIdentities: async () => [] }
        : key === "configModule"
          ? { projectConfig: { http: { jwtSecret: SECRET.value } } }
          : { warn: (message: string) => warnings.push(message) },
} as never

beforeEach(() => {
  deliverShopMail.mockReset().mockResolvedValue({ sent: true })
  eventEnabled.mockReset().mockResolvedValue(true)
  customers.retrieveCustomer.mockReset().mockResolvedValue(account())
  customers.listCustomers.mockReset().mockResolvedValue([account()])
  customers.updateCustomers.mockReset().mockResolvedValue({})
  customers.listCustomerAddresses.mockReset().mockResolvedValue([{ customer_id: "cus_1" }])
  warnings.length = 0
})

describe("customerFactsOf", () => {
  it("the contact, the DEFAULT billing and the DEFAULT shipping address (no third one), the tax number, the country by name", () => {
    const facts = customerFactsOf(account() as never)
    expect(facts).toMatchObject({
      name: "Kiss Márta",
      email: "marta@example.hu",
      phone: "+36 20 123 4567",
      billing: { company: "Minta Kft.", tax_id: "12345678-1-42", line1: "Minta utca 12.", postal_code: "1111", city: "Budapest", country: "Magyarország" },
      shipping: { line1: "Szállító tér 3.", city: "Szeged", tax_id: null, company: null },
    })
    expect(JSON.stringify(facts)).not.toContain("Harmadik")
  })

  it("an account with no address and no phone carries nulls, not empty blocks", () => {
    expect(customerFactsOf(account({ addresses: [], phone: null }) as never)).toMatchObject({ phone: null, billing: null, shipping: null })
    // an address with no street is no address
    expect(customerFactsOf(account({ addresses: [{ address_1: " ", is_default_billing: true }] }) as never).billing).toBeNull()
  })
})

describe("notifyCustomerRegistered", () => {
  it("one mail per account, rendered by the OS, with the data and the points the bonus credited", async () => {
    expect(await notifyCustomerRegistered(container, { customer_id: "cus_1", loyalty_points: 500 }, ON)).toEqual({ sent: true })
    expect(deliverShopMail.mock.calls[0][1]).toMatchObject({
      to: "marta@example.hu",
      template: "customer-registered",
      idempotency_key: "customer-registered:cus_1",
      resource_id: "cus_1",
      content: { subject: "", text: "", html: "" },
      render: { template: "customer-registered", facts: { loyalty_points: 500, customer: { email: "marta@example.hu" } } },
      common: { customer_name: "Kiss Márta", order_created_at: null, locale: "hu", order_view_url: null },
    })
  })

  it("no credited points: the fact is null (the mail then says nothing about points)", async () => {
    for (const points of [null, 0, -3]) {
      deliverShopMail.mockClear()
      await notifyCustomerRegistered(container, { customer_id: "cus_1", loyalty_points: points }, ON)
      expect(deliverShopMail.mock.calls[0][1].render.facts.loyalty_points).toBeNull()
    }
  })

  it("a guest checkout's record (no account) and an account with no address get nothing", async () => {
    customers.retrieveCustomer.mockResolvedValue(account({ has_account: false }))
    expect(await notifyCustomerRegistered(container, { customer_id: "cus_1", loyalty_points: 500 }, ON)).toEqual({ sent: false, reason: "no_account" })
    customers.retrieveCustomer.mockResolvedValue(account({ email: " " }))
    expect(await notifyCustomerRegistered(container, { customer_id: "cus_1", loyalty_points: 500 }, ON)).toEqual({ sent: false, reason: "no_account" })
    expect(deliverShopMail).not.toHaveBeenCalled()
  })

  it("sends nothing with the mail switch off, the OS renderer off or the event off", async () => {
    expect(await notifyCustomerRegistered(container, { customer_id: "cus_1", loyalty_points: 1 }, { ...ON, ACROPORA_WEBSHOP_MAIL: "" })).toEqual({ sent: false, reason: "mail_off" })
    expect(await notifyCustomerRegistered(container, { customer_id: "cus_1", loyalty_points: 1 }, { ...ON, ACROPORA_WEBSHOP_MAIL_RENDERER: "" })).toEqual({ sent: false, reason: "os_renderer_off" })
    eventEnabled.mockResolvedValue(false)
    expect(await notifyCustomerRegistered(container, { customer_id: "cus_1", loyalty_points: 1 }, ON)).toEqual({ sent: false, reason: "switch_off" })
    expect(deliverShopMail).not.toHaveBeenCalled()
  })

  it("a failure is a result and a log line with the id and the error KIND, never an address", async () => {
    deliverShopMail.mockRejectedValue(new TypeError("marta@example.hu bounced"))
    expect(await notifyCustomerRegistered(container, { customer_id: "cus_1", loyalty_points: 1 }, ON)).toEqual({ sent: false, reason: "failed" })
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain("cus_1")
    expect(warnings[0]).toContain("TypeError")
    expect(warnings[0]).not.toContain("marta@example.hu")
  })

  it("a mail that waits for the OS is named as such", async () => {
    deliverShopMail.mockResolvedValue({ sent: false, queued: true, reason: "x" })
    expect(await notifyCustomerRegistered(container, { customer_id: "cus_1", loyalty_points: 1 }, ON)).toEqual({ sent: false, reason: "queued" })
  })
})

/*
  THE ADDRESS CONFIRMATION (task megerositett-cim). What must fail: anything the account's opener typed in the mail (it may reach somebody who never
  heard of the shop); a link that is not this customer's or this address's; two askings under one key; a mail without a usable secret or page.
*/
describe("notifyAddressConfirm", () => {
  it("carries the link with the signed token and its days, and NOTHING that was typed into the account", async () => {
    expect(await notifyAddressConfirm(container, { customer_id: "cus_1", request: "sign-up" }, ON)).toEqual({ sent: true })
    const mail = deliverShopMail.mock.calls[0][1]
    expect(mail).toMatchObject({
      to: "marta@example.hu",
      template: "address-confirm",
      idempotency_key: "address-confirm:cus_1:sign-up",
      resource_id: "cus_1",
      common: { customer_name: null, order_created_at: null, locale: "hu", order_view_url: null },
    })
    const { confirm_url, valid_days, ...rest } = mail.render.facts
    expect([valid_days, rest]).toEqual([7, {}])
    const url = new URL(confirm_url)
    expect(url.origin + url.pathname).toBe("https://shop.example.test/hu/email-megerosites")
    expect(verifyAddressToken(url.searchParams.get("token"), SECRET.value)).toEqual({ customerId: "cus_1", email: "marta@example.hu" })
    for (const typed of ["Márta", "Kiss", "Minta", "123 4567"]) expect(JSON.stringify(mail)).not.toContain(typed)
  })

  it("no account, no usable secret, no storefront address: no mail", async () => {
    customers.retrieveCustomer.mockResolvedValue(account({ has_account: false }))
    expect(await notifyAddressConfirm(container, { customer_id: "cus_1", request: "a" }, ON)).toEqual({ sent: false, reason: "no_account" })
    customers.retrieveCustomer.mockResolvedValue(account())
    expect(await notifyAddressConfirm(container, { customer_id: "cus_1", request: "a" }, { ...ON, ACROPORA_STOREFRONT_URL: "" })).toEqual({
      sent: false,
      reason: "no_storefront_url",
    })
    SECRET.value = "supersecret"
    expect(await notifyAddressConfirm(container, { customer_id: "cus_1", request: "a" }, ON)).toEqual({ sent: false, reason: "no_secret" })
    SECRET.value = "s".repeat(40)
    expect(deliverShopMail).not.toHaveBeenCalled()
  })
})

describe("an address nobody has confirmed gets the confirmation mail and no other", () => {
  it("a changed password: no notice", async () => {
    customers.listCustomers.mockResolvedValue([account({ metadata: null })])
    expect(await notifyPasswordChanged(container, { email: "marta@example.hu", changed_at: 1 }, ON)).toEqual({ sent: false, reason: "address_not_known" })
    expect(deliverShopMail).not.toHaveBeenCalled()
  })

  it("changed data: no mail, and the baseline moves, so nothing old goes out after the confirmation", async () => {
    customers.retrieveCustomer.mockResolvedValue(account({ metadata: { acropora_verified_email: "regi@example.hu", [MAIL_DATA_HASH_KEY]: "0000000000000000" } }))
    expect(await notifyCustomerUpdated(container, { customer_id: "cus_1" }, ON)).toEqual({ sent: false, reason: "address_not_known" })
    expect(deliverShopMail).not.toHaveBeenCalled()
    expect(customers.updateCustomers).toHaveBeenCalledTimes(1)
  })

  it("a customer brought over from the old shop gets both", async () => {
    const metadata = { acropora_verified_email: null, unas_identity: "imported", [MAIL_DATA_HASH_KEY]: "0000000000000000" }
    customers.listCustomers.mockResolvedValue([account({ metadata })])
    customers.retrieveCustomer.mockResolvedValue(account({ metadata }))
    expect(await notifyPasswordChanged(container, { email: "marta@example.hu", changed_at: 1 }, ON)).toEqual({ sent: true })
    expect(await notifyCustomerUpdated(container, { customer_id: "cus_1" }, ON)).toEqual({ sent: true })
  })
})

describe("notifyPasswordChanged", () => {
  it("the account by its address, the forgot-password page in the facts, one key per change", async () => {
    expect(await notifyPasswordChanged(container, { email: "Marta@Example.hu", changed_at: 1766000000000 }, ON)).toEqual({ sent: true })
    expect(customers.listCustomers).toHaveBeenCalledWith({ email: "marta@example.hu", has_account: true }, expect.anything())
    expect(deliverShopMail.mock.calls[0][1]).toMatchObject({
      template: "password-changed",
      idempotency_key: "password-changed:cus_1:1766000000000",
      render: { template: "password-changed", facts: { forgot_password_url: "https://shop.example.test/hu/elfelejtett-jelszo" } },
    })
  })

  it("speaks the language it is given, else the account's", async () => {
    const env = { ...ON, ACROPORA_WEBSHOP_MAIL_ENGLISH: "on" }
    const change = { email: "marta@example.hu", changed_at: 1 }
    await notifyPasswordChanged(container, { ...change, language: "en" }, env)
    await notifyPasswordChanged(container, change, env)
    customers.listCustomers.mockResolvedValue([account({ metadata: { ...account().metadata, storefront_locale: "en" } })])
    await notifyPasswordChanged(container, change, env)
    await notifyPasswordChanged(container, { ...change, language: "hu" }, env)
    expect(deliverShopMail.mock.calls.map((call) => call[1].common.locale)).toEqual(["en", "hu", "en", "hu"])
  })

  it("no account for the address, or no storefront address: no mail, never a link to nowhere", async () => {
    customers.listCustomers.mockResolvedValue([])
    expect(await notifyPasswordChanged(container, { email: "x@example.hu", changed_at: 1 }, ON)).toEqual({ sent: false, reason: "no_account" })
    customers.listCustomers.mockResolvedValue([account()])
    expect(await notifyPasswordChanged(container, { email: "marta@example.hu", changed_at: 1 }, { ...ON, ACROPORA_STOREFRONT_URL: "" })).toEqual({
      sent: false,
      reason: "no_storefront_url",
    })
    expect(deliverShopMail).not.toHaveBeenCalled()
  })
})

describe("notifyNewsletterUnsubscribed", () => {
  const row = { row_id: "nl_1", email: "marta@example.hu", name: "Kiss Márta", language: "hu", left_at: 1766000000000 }

  it("goes to the row's address, keyed by the row and the leaving's moment", async () => {
    expect(await notifyNewsletterUnsubscribed(container, row, ON)).toEqual({ sent: true })
    expect(deliverShopMail.mock.calls[0][1]).toMatchObject({
      to: "marta@example.hu",
      template: "newsletter-unsubscribed",
      idempotency_key: "newsletter-unsubscribed:nl_1:1766000000000",
      resource_id: "nl_1",
      render: { template: "newsletter-unsubscribed", facts: {} },
      common: { customer_name: "Kiss Márta", locale: "hu" },
    })
  })

  it("the row's language decides only with the English mails on", async () => {
    await notifyNewsletterUnsubscribed(container, { ...row, language: "en" }, ON)
    expect(deliverShopMail.mock.calls[0][1].common.locale).toBe("hu")
    await notifyNewsletterUnsubscribed(container, { ...row, language: "en" }, { ...ON, ACROPORA_WEBSHOP_MAIL_ENGLISH: "on" })
    expect(deliverShopMail.mock.calls[1][1].common.locale).toBe("en")
  })

  it("never throws", async () => {
    deliverShopMail.mockRejectedValue(new Error("down"))
    expect(await notifyNewsletterUnsubscribed(container, row, ON)).toEqual({ sent: false, reason: "failed" })
  })
})

const shownHash = () => mailDataHash(customerFactsOf(account() as never))

describe("notifyCustomerUpdated (the mail goes only when what it SHOWS changed)", () => {
  it("the same hash: nothing goes and nothing is written (this is how the hash's own write event ends)", async () => {
    customers.retrieveCustomer.mockResolvedValue(account({ metadata: { [MAIL_DATA_HASH_KEY]: shownHash() } }))
    expect(await notifyCustomerUpdated(container, { customer_id: "cus_1" }, ON)).toEqual({ sent: false, reason: "unchanged" })
    expect(deliverShopMail).not.toHaveBeenCalled()
    expect(customers.updateCustomers).not.toHaveBeenCalled()
  })

  it("an account with no hash yet is a BASELINE: the hash is written, no mail goes", async () => {
    expect(await notifyCustomerUpdated(container, { customer_id: "cus_1" }, ON)).toEqual({ sent: false, reason: "baseline" })
    expect(deliverShopMail).not.toHaveBeenCalled()
    expect(customers.updateCustomers).toHaveBeenCalledWith("cus_1", { metadata: { [MAIL_DATA_HASH_KEY]: shownHash() } })
  })

  it("a different hash: the mail goes with the data as it stands, keyed by the hash, then the hash moves", async () => {
    customers.retrieveCustomer.mockResolvedValue(account({ metadata: { [MAIL_DATA_HASH_KEY]: "0000000000000000", cookie: "x" } }))
    expect(await notifyCustomerUpdated(container, { customer_id: "cus_1" }, ON)).toEqual({ sent: true })
    expect(deliverShopMail.mock.calls[0][1]).toMatchObject({
      template: "customer-updated",
      idempotency_key: `customer-updated:cus_1:0000000000000000:${shownHash()}:${new Date().toISOString().slice(0, 10)}`,
      render: { template: "customer-updated", facts: { customer: { email: "marta@example.hu" } } },
    })
    // only this one key is sent: Medusa merges it into the customer's metadata
    expect(customers.updateCustomers).toHaveBeenCalledWith("cus_1", { metadata: { [MAIL_DATA_HASH_KEY]: shownHash() } })
  })

  it("a change BACK (A to B, then B to A) is a change of its own: its key differs from the first A's (barracuda #1150)", async () => {
    const keys: string[] = []
    deliverShopMail.mockImplementation(async (_container: unknown, mail: { idempotency_key: string }) => (keys.push(mail.idempotency_key), { sent: true }))
    // the account shows A; its stored hash is B's: the change B to A
    customers.retrieveCustomer.mockResolvedValue(account({ metadata: { [MAIL_DATA_HASH_KEY]: "bbbbbbbbbbbbbbbb" } }))
    await notifyCustomerUpdated(container, { customer_id: "cus_1" }, ON)
    // the earlier change to A came from another hash
    customers.retrieveCustomer.mockResolvedValue(account({ metadata: { [MAIL_DATA_HASH_KEY]: "cccccccccccccccc" } }))
    await notifyCustomerUpdated(container, { customer_id: "cus_1" }, ON)
    expect(new Set(keys).size).toBe(2)
    // the same transition twice (a race or a redelivery) is one key
    customers.retrieveCustomer.mockResolvedValue(account({ metadata: { [MAIL_DATA_HASH_KEY]: "bbbbbbbbbbbbbbbb" } }))
    await notifyCustomerUpdated(container, { customer_id: "cus_1" }, ON)
    expect(keys[2]).toBe(keys[0])
  })

  it("a change the mail does not show (a cookie choice, the ÁSZF record) does not move the hash", () => {
    const base = customerFactsOf(account() as never)
    const other = customerFactsOf(account({ metadata: { cookie_consent: "all" } }) as never)
    expect(mailDataHash(other)).toBe(mailDataHash(base))
    expect(mailDataHash(customerFactsOf(account({ phone: "+36 1 111 1111" }) as never))).not.toBe(mailDataHash(base))
  })

  it("an event switched off still moves the baseline, so switching it on later sends no old change", async () => {
    customers.retrieveCustomer.mockResolvedValue(account({ metadata: { [MAIL_DATA_HASH_KEY]: "0000000000000000" } }))
    eventEnabled.mockResolvedValue(false)
    expect(await notifyCustomerUpdated(container, { customer_id: "cus_1" }, ON)).toEqual({ sent: false, reason: "switch_off" })
    expect(customers.updateCustomers).toHaveBeenCalledTimes(1)
  })

  it("a failure while sending leaves the hash where it was (the next event retries; the key keeps it from doubling)", async () => {
    customers.retrieveCustomer.mockResolvedValue(account({ metadata: { [MAIL_DATA_HASH_KEY]: "0000000000000000" } }))
    deliverShopMail.mockRejectedValue(new Error("down"))
    expect(await notifyCustomerUpdated(container, { customer_id: "cus_1" }, ON)).toEqual({ sent: false, reason: "failed" })
    expect(customers.updateCustomers).not.toHaveBeenCalled()
  })

  it("the registration mail writes the baseline of what it showed", async () => {
    await notifyCustomerRegistered(container, { customer_id: "cus_1", loyalty_points: null }, ON)
    expect(customers.updateCustomers).toHaveBeenCalledWith("cus_1", { metadata: { [MAIL_DATA_HASH_KEY]: shownHash() } })
  })
})

describe("the data-change subscriber", () => {
  it("listens ONLY to the store routes' own event: not the module's address events, not the workflow customer.updated (barracuda, #1180)", () => {
    expect(changedConfig.event).toEqual(["acropora.customer.self-data-changed"])
    // the cutover's import (createCustomers with addresses, createCustomerAddresses) emits these, and an admin edit the last one: none is listened to
    for (const name of ["customer.customer-address.created", "customer.customer-address.updated", "customer-address.created", "customer.updated", "customer.customer.created"])
      expect(changedConfig.event).not.toContain(name)
  })

  it("the event carries the CUSTOMER's id, and the mail is asked for that customer", async () => {
    customers.retrieveCustomer.mockResolvedValue(account({ metadata: { [MAIL_DATA_HASH_KEY]: "0000000000000000" } }))
    await customerDataChangedMail({ event: { name: "acropora.customer.self-data-changed", data: { id: "cus_1" } }, container } as never)
    expect(customers.retrieveCustomer).toHaveBeenLastCalledWith("cus_1", expect.anything())
  })

  it("no id: nothing, and no throw; a failing lookup is logged, not thrown", async () => {
    await customerDataChangedMail({ event: { name: "acropora.customer.self-data-changed", data: {} }, container } as never)
    expect(customers.retrieveCustomer).not.toHaveBeenCalled()
    customers.retrieveCustomer.mockRejectedValue(new TypeError("db"))
    await expect(customerDataChangedMail({ event: { name: "acropora.customer.self-data-changed", data: { id: "cus_1" } }, container } as never)).resolves.toBeUndefined()
  })
})

/*
  THE DELETION'S MAIL (Balázs's UNAS text 4; commerce #1153). What must fail: the mail sent to anything but the address read BEFORE the
  deletion; a repeat (no address left) mailing at all; a second mail for the same account; a throw out of it.
*/
describe("notifyCustomerDeleted", () => {
  const input = { customer_id: "cus_1", email: "marta@example.hu", name: "Kiss Márta" }

  it("goes to the address read before the deletion, once per account", async () => {
    expect(await notifyCustomerDeleted(container, input, ON)).toEqual({ sent: true })
    expect(deliverShopMail.mock.calls[0][1]).toMatchObject({
      to: "marta@example.hu",
      template: "customer-deleted",
      idempotency_key: "customer-deleted:cus_1",
      resource_id: "cus_1",
      render: { template: "customer-deleted", facts: {} },
      common: { customer_name: "Kiss Márta", locale: "hu" },
    })
  })

  it("a repeat with no address left mails nothing", async () => {
    expect(await notifyCustomerDeleted(container, { ...input, email: null }, ON)).toEqual({ sent: false, reason: "no_account" })
    expect(deliverShopMail).not.toHaveBeenCalled()
  })

  it("never throws", async () => {
    deliverShopMail.mockRejectedValue(new Error("down"))
    expect(await notifyCustomerDeleted(container, input, ON)).toEqual({ sent: false, reason: "failed" })
  })
})

/*
  THE ACCOUNT'S OWN LANGUAGE (card acf45cd3: an English buyer got the welcome, the data-change and the password notice in Hungarian).
  WHAT TURNS THIS RED: a mail ignoring the language stored at registration; an account without one getting anything but Hungarian; the
  data-change hash moving with the language (every English account would then be mailed for nothing).
*/
describe("the account mails are in the language the account signed up in", () => {
  const ENGLISH = { ...ON, ACROPORA_WEBSHOP_MAIL_ENGLISH: "on" }
  const english = () => account({ metadata: { storefront_locale: "en" } })
  const sent = () => deliverShopMail.mock.calls[0][1]

  it("the welcome: English, with the country named in English", async () => {
    customers.retrieveCustomer.mockResolvedValue(english())
    await notifyCustomerRegistered(container, { customer_id: "cus_1", loyalty_points: null }, ENGLISH)
    expect(sent().common.locale).toBe("en")
    expect(sent().render.facts.customer.billing.country).toBe("Hungary")
    // "Dear Márta Kiss", not the Hungarian order
    expect(sent().common.customer_name).toBe("Márta Kiss")
    expect(sent().render.facts.customer.name).toBe("Márta Kiss")
  })

  it("the password notice: English, and its link is the English page", async () => {
    customers.listCustomers.mockResolvedValue([english()])
    await notifyPasswordChanged(container, { email: "marta@example.hu", changed_at: 1 }, ENGLISH)
    expect(sent().common.locale).toBe("en")
    expect(sent().render.facts.forgot_password_url).toContain("/en-hu/elfelejtett-jelszo")
  })

  it("the data change: English, and the stored hash is the same one a Hungarian account has", async () => {
    customers.retrieveCustomer.mockResolvedValue(account({ metadata: { storefront_locale: "en", [MAIL_DATA_HASH_KEY]: "old" } }))
    await notifyCustomerUpdated(container, { customer_id: "cus_1" }, ENGLISH)
    expect(sent().common.locale).toBe("en")
    expect(customers.updateCustomers).toHaveBeenCalledWith("cus_1", { metadata: { [MAIL_DATA_HASH_KEY]: mailDataHash(customerFactsOf(account() as never)) } })
  })

  it("an account with no stored language stays Hungarian, the English mails on", async () => {
    await notifyCustomerRegistered(container, { customer_id: "cus_1", loyalty_points: null }, ENGLISH)
    expect(sent().common.locale).toBe("hu")
  })

  it("with the English mails off, an English account gets Hungarian", async () => {
    customers.retrieveCustomer.mockResolvedValue(english())
    await notifyCustomerRegistered(container, { customer_id: "cus_1", loyalty_points: null }, ON)
    expect(sent().common.locale).toBe("hu")
  })

  it("the deletion notice takes the language the deletion read", async () => {
    await notifyCustomerDeleted(container, { customer_id: "cus_1", email: "marta@example.hu", name: null, language: "en" }, ENGLISH)
    expect(sent().common.locale).toBe("en")
  })
})
