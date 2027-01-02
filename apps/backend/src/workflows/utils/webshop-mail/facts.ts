import type { BuyerCompany } from "./buyer-company"
import type { LegalUrls } from "./legal-links"
import type { OrderLocale } from "../order-locale"
import type { OrderMoneyPart } from "../order-refunds"
import type { MailLine, MailOrder } from "./order-placed-mail"
import type { LoadedOrder } from "./prepare"
import type { RefundMailFacts } from "./refund-mail"
import type { ShippedMailFacts } from "./shipped-mail"
import type { StatusMailStatus } from "./status-mail"

/**
 * WHAT THE SHOP SENDS THE OS TO RENDER A MAIL (Levélsablonok; Balázs,
 * 2026-10-05 20:11 UTC: the OS renders, the shop sends; nautilus 26550/26557).
 *
 *   POST <ACROPORA_OS_MAIL_RENDER_URL>  { template, facts_version: 1, facts }
 *   -> { subject, html, text, customized }
 *
 * THE FACTS ARE A CONTRACT WITH ANOTHER REPOSITORY, not an internal type:
 * they are the inputs the shop's own mail builders take today (the OS turns
 * them into variables and blocks, and keeps today's text as its default).
 * A change here changes what the OS receives; the contract spec pins every
 * key, so such a change is red until `WEBSHOP_MAIL_FACTS_VERSION` and the OS
 * follow. Money is a number in forint, a time an ISO string; the OS formats.
 */
export const WEBSHOP_MAIL_FACTS_VERSION = 1 as const

/**
 * The templates. The ten (acrobot 26554): the prompt's eight, link and
 * reminder apart, and the closed status; the eleventh, the split notice (C/3,
 * acrobot 26651), added while v1 had not yet rendered a mail anywhere.
 */
export const WEBSHOP_MAIL_TEMPLATES = [
  "order-placed",
  "order-status-confirmed",
  "order-status-out_for_delivery",
  "order-status-ready_for_pickup",
  "order-status-closed",
  // the twenty-second and twenty-third (card cdb171a9, acrobot's order 2026-12-17): the statuses that had no mail, Készletezés alatt and Sikertelenül
  // lezárt rendelés; an older OS answers 422 and the mail waits in the outbox until the OS knows the template
  "order-status-stocking",
  "order-status-closed_unsuccessfully",
  "order-shipped",
  "order-payment-delayed",
  "order-payment-link",
  "order-payment-reminder",
  "payment-refunded",
  "order-split",
  // the twelfth (V1.2 slice 4, Balázs 2026-11-04): the acknowledgement of a problem report; the OS has no text for
  // it on an older version and answers 422, so the mail waits in the outbox until the OS knows the template
  "problem-report-received",
  // the thirteenth (V0.3 slice 2): the acknowledgement of a withdrawal declaration, on a durable medium; the OS has no
  // text for it until its template exists and answers 422, so the mail waits in the outbox until the OS knows it
  "withdrawal-received",
  // the fourteenth (card d707cf5f): the newsletter's confirmation link (double opt-in); no order behind it, so its common
  // facts come from the sign-up (the name typed, the form's language). An older OS answers 422 and the mail waits.
  "newsletter-confirm",
  // the fifteenth (V2.4, card 0c1265d2): the stock alert's confirmation link ("Szólj, ha jön hasonló"), the newsletter's
  // double opt-in; no order behind it, its common facts come from the sign-up (no name, the form's language). An older OS answers 422 and the mail waits.
  "stock-alert-confirm",
  // the sixteenth (V2.4, card 0c1265d2): the stock alert's arrival, one mail to a confirmed row when a piece of its subject
  // becomes buyable (`arrival.ts`); no order behind it either. An older OS answers 422 and the mail waits.
  "stock-alert-arrival",
  // the seventeenth (card 7bfca4eb): the customer's password-reset link (Medusa's `auth.password_reset`); no order behind it, its
  // common facts come from the account (the name, the language the request was made in). An older OS answers 422 and the mail waits.
  "password-reset",
  // the eighteenth and nineteenth (card 28d69de0, slice 3): Google sign-in's confirmation link to a non-gmail address, and the notice that a
  // Google sign-in was tied to the account; no order behind them, their common facts come from the account. An older OS answers 422 and the mail waits.
  "google-link-confirm",
  "google-linked",
  // the twentieth (V1 K6, slice 3): the old shop's closing, to every registered UNAS customer before the switch, sent by Brevo; no order
  // and no token behind it (Medusa's reset token lives 15 minutes, this mail is read days later): the new shop, the forgot-password page
  // and the day.
  "unas-closing",
  // the password setup before the UNAS is terminated (Balázs 2026-12-13): to an imported customer who has not signed in, by a hand-run
  // script, sent by Brevo; no order and no token behind it. An older OS answers 422 and nothing goes out.
  "unas-password-setup",
  // the twenty-first (card cdb171a9, Balázs 2026-12-17 "Sikeres fizetés"): the money really arrived (a card charge, a bank transfer received); an older OS
  // answers 422 and the mail waits in the outbox until the OS knows the template
  "payment-succeeded",
  // the twenty-second to twenty-fifth (card cdb171a9, Balázs's UNAS "Értesítések" table, acrobot's order 2026-12-17): the account's mails. No order behind them:
  // the common facts come from the account. An older OS answers 422 and the mail waits in the outbox until the OS knows the template.
  "customer-registered",
  "customer-updated",
  "password-changed",
  "newsletter-unsubscribed",
  // the twenty-eighth (Balázs's UNAS text 4, 2026-12-17): the customer deleted their own account (commerce #1153). An older OS answers 422 and
  // the mail waits in the outbox until the OS knows the template.
  "customer-deleted",
  // the twenty-ninth (card cdb171a9, Balázs's UNAS text 8): the card was refused at the checkout; no order exists, the link goes back to the cart
  "payment-failed",
  // the thirtieth (task megerositett-cim): the link that confirms an account's address; it carries no name. An older OS answers 422 and the
  // mail waits in the outbox until the OS knows the template.
  "address-confirm",
] as const
export type WebshopMailTemplate = (typeof WEBSHOP_MAIL_TEMPLATES)[number]

/** The account's data as the registration and the data-change mails show it (the OS prints it under the greeting). */
export type CustomerFactsAddress = {
  name: string | null
  company: string | null
  tax_id: string | null
  line1: string
  postal_code: string
  city: string
  country: string | null
}
export type CustomerFacts = {
  name: string | null
  email: string
  phone: string | null
  billing: CustomerFactsAddress | null
  shipping: CustomerFactsAddress | null
}

/** In every template's facts, on top (nautilus 26557): both may be null. */
type CommonFacts = {
  /** "Vezetéknév Keresztnév", from the billing address, as the invoice writes it. */
  customer_name: string | null
  /** When the order was placed, ISO. */
  order_created_at: string | null
  /**
   * The language the customer ordered in (`storefront_locale` on the order,
   * order-locale.ts; an order without it is Hungarian). The OS writes the mail
   * in it. ADDED WITHOUT RAISING THE VERSION, as `legal_version` and G3's keys
   * were: the OS reads the facts key by key and treats a missing `locale` as
   * Hungarian, so the OS and this shop can be deployed in either order
   * (card d5c6befd). The OS must not be sent `en` before its English words are
   * merged (acropora-os, second step).
   */
  locale: OrderLocale
  /**
   * The address of the storefront's guest order page in the mail's language (`order-view-url.ts`), or null when the
   * shop does not know its own https address. A fact, not a sentence: the OS draws the link, in its own words, where
   * its template wants one. ADDED WITHOUT RAISING THE VERSION (an unknown key is ignored by an older OS).
   */
  order_view_url: string | null
  /**
   * The addresses of the storefront's ASZF and privacy-notice pages in the mail's language (`legal-links.ts`), or null
   * without the shop's Fogyasztóbarát switch or its https address. OPTIONAL (the mails with their own `common` do not
   * send it), and only the order confirmation draws it. ADDED WITHOUT RAISING THE VERSION (an unknown key is ignored by an
   * older OS).
   */
  legal_urls?: LegalUrls | null
}

type PaymentLinkFacts = CommonFacts & {
  order: LoadedOrder
  url: string
  /** ISO; the OS writes the Budapest calendar day. */
  expires_at: string
  amount: number
  /** A mixed cart's pickup order, paid with the same link. */
  pickup: LoadedOrder | null
}

export type WebshopMailFactsOf = {
  /**
   * `legal_version` (commerce-audit-p0, P0 #2, acrobot 36693): the version of
   * the legal documents the customer accepted at checkout, from the cart's
   * `aszf_elfogadas.verzio`; null when the cart carries no record. The OS picks
   * the legal blocks of that version for the confirmation (ASZF, withdrawal
   * information and form, privacy, the company's data), and answers 422 for a
   * version it does not know, so a mail is held rather than sent with another
   * text. ADDED WITHOUT RAISING THE VERSION, as G3 added its optional keys: the
   * OS reads the facts key by key and ignores one it does not know, so an older
   * OS renders the mail as before, without the legal part.
   */
  /**
   * `buyer_company` (card aba7120c, A15): the company and tax number of a company purchase (the billing address's `company` and
   * its `metadata.tax_id`), for the confirmation's billing sentence. ABSENT for a private purchase, so its request is what it
   * was. ADDED WITHOUT RAISING THE VERSION: the OS reads the facts key by key and ignores one it does not know, so the OS and this
   * shop deploy in either order (an older OS renders the confirmation without the sentence).
   */
  "order-placed": CommonFacts & { orders: MailOrder[]; legal_version: string | null; buyer_company?: BuyerCompany }
  "order-status-confirmed": CommonFacts & { order: LoadedOrder }
  "order-status-out_for_delivery": CommonFacts & { order: LoadedOrder }
  "order-status-ready_for_pickup": CommonFacts & { order: LoadedOrder }
  "order-status-closed": CommonFacts & { order: LoadedOrder }
  "order-status-stocking": CommonFacts & { order: LoadedOrder }
  /**
   * `refunds` (card 3d48e648): what the customer gets back, each means of payment with its amount and whether it really went back
   * (`order-refunds.ts`, the parts the order's page shows, a card-only order included). EMPTY when no money came, so the mail
   * then says nothing about money; NULL when it could not be read. ADDED WITHOUT RAISING THE VERSION: an older OS ignores the
   * key and writes its old sentence, so the OS and this shop deploy in either order.
   */
  "order-status-closed_unsuccessfully": CommonFacts & {
    order: LoadedOrder
    refunds: OrderMoneyPart[] | null
    /** Only when true: the pickup order of this mixed cart was never made and is not coming (card c550937d). */
    pickup_dropped?: boolean
  }
  "order-shipped": CommonFacts & { shipped: ShippedMailFacts }
  "order-payment-delayed": CommonFacts & {
    order: LoadedOrder
    amount: number
    pickup_display_id: number | string | null
  }
  "order-payment-link": PaymentLinkFacts
  "order-payment-reminder": PaymentLinkFacts
  "payment-refunded": CommonFacts & { refund: RefundMailFacts }
  /** The split notice: the part that comes now (`order`), the one that comes later, and how both are paid. */
  "order-split": CommonFacts & { order: LoadedOrder; split_order: LoadedOrder; payment: "card" | "cod" | "store" | "transfer" }
  /** The order's number and the case reference the customer was given when filing; nothing else of the report. */
  "problem-report-received": CommonFacts & { display_id: number | string; report_id: string }
  /**
   * The withdrawal declaration's acknowledgement: what the customer declared and when the shop received it. `declared_name`
   * is the name typed into the declaration (it may differ from the billing name in `customer_name`); `item_ids` are the order
   * lines withdrawn from (the OS names them from the order); `received_at` is the shop server's time of receipt, ISO.
   */
  "withdrawal-received": CommonFacts & {
    display_id: number | string
    withdrawal_id: string
    declared_name: string
    item_ids: string[]
    received_at: string
  }
  /**
   * The newsletter's confirmation (double opt-in): the link that confirms (it works once, until `expires_at`, ISO), and
   * the link that leaves the list. `customer_name` is the name typed into the sign-up; `order_created_at` and
   * `order_view_url` are null (there is no order).
   */
  "newsletter-confirm": CommonFacts & {
    confirm_url: string
    unsubscribe_url: string
    expires_at: string
  }
  /**
   * The stock alert's confirmation (double opt-in): the two links, the link's end (ISO), and what the address signed up
   * for (`subject_label`, a species "Acropora abrolhosensis" or a product's title). No name was asked: `customer_name`,
   * `order_created_at` and `order_view_url` are null.
   */
  "stock-alert-confirm": CommonFacts & {
    confirm_url: string
    unsubscribe_url: string
    expires_at: string
    subject_label: string
  }
  /**
   * The stock alert's arrival: what the address waited for (`subject_label`), the piece that came (`product_title`, and
   * `product_url`, its storefront page in the mail's language) and the leaving link. No name, no order: `customer_name`,
   * `order_created_at` and `order_view_url` are null.
   */
  "stock-alert-arrival": CommonFacts & {
    subject_label: string
    product_title: string
    product_url: string
    unsubscribe_url: string
  }
  /**
   * The customer's password-reset link (`auth.password_reset`, card 7bfca4eb): the link to the storefront's new-password page with the
   * token in the query (it works ONCE and for `valid_minutes` minutes: Medusa's fixed 15), and how long it lives, so the mail can say it.
   * `customer_name` is the account's name when it has one; `order_created_at` and `order_view_url` are null (there is no order).
   */
  "password-reset": CommonFacts & {
    reset_url: string
    valid_minutes: number
  }
  /**
   * THE PAYMENT REACHED US (card cdb171a9): the order's number and the amount paid (the captures' sum). The order is behind it, so the common facts come from it.
   */
  "payment-succeeded": CommonFacts & {
    display_id: number | string
    amount: number
    /** Gift cards only (card 125456f5): sent only then; an OS that does not know it renders as before. */
    digital?: boolean
    /** Collected in the shop: sent only then, like `digital`. */
    store_pickup?: boolean
  }
  /**
   * THE CUSTOMER REGISTERED (card cdb171a9; Balázs's UNAS text 1): the data the account holds, and the loyalty bonus the shop REALLY credited for the
   * registration (null when none: the mail never promises points the account does not have).
   */
  "customer-registered": CommonFacts & {
    customer: CustomerFacts
    loyalty_points: number | null
  }
  /** THE CUSTOMER'S DATA CHANGED (card cdb171a9; Balázs's UNAS text 2): the data as it stands now. */
  "customer-updated": CommonFacts & { customer: CustomerFacts }
  /** THE PASSWORD WAS CHANGED (card cdb171a9): the notice, with the "Elfelejtett jelszó" page for whoever did not do it. */
  "password-changed": CommonFacts & { forgot_password_url: string }
  /**
   * THE CARD WAS REFUSED AT THE CHECKOUT (card cdb171a9; Balázs's UNAS text 8): no order exists. `retry_url` is the cart's page, where the customer pays again;
   * `amount` is the cart's total in whole forint (null when it could not be read: the mail then names none). `order_created_at` and `order_view_url` are null.
   */
  "payment-failed": CommonFacts & { retry_url: string; amount: number | null }
  /** THE CUSTOMER LEFT THE NEWSLETTER (card cdb171a9; Balázs's UNAS text 10): nothing but the confirmation of the leaving. */
  "newsletter-unsubscribed": CommonFacts
  /** THE CUSTOMER DELETED THEIR ACCOUNT (Balázs's UNAS text 4): only the greeting; the address and the name were read BEFORE the deletion. */
  "customer-deleted": CommonFacts
  /**
   * The old shop's closing (V1 K6, slice 3): the storefront's forgot-password page and the day the old (UNAS) shop closes (an ISO
   * date). `customer_name` is the account's name; `order_created_at` and `order_view_url` are null (there is no order).
   */
  "unas-closing": CommonFacts & {
    /** the new shop's address (Balázs 2026-12-15: the mail goes BEFORE the switch, to every registered UNAS customer; OS #3525) */
    new_shop_url: string
    forgot_password_url: string
    closes_at: string
  }
  /**
   * The password setup before the UNAS is terminated: the new shop and the forgot-password page, where the customer asks for the
   * reset link themselves. `order_created_at` and `order_view_url` are null.
   */
  "unas-password-setup": CommonFacts & {
    new_shop_url: string
    forgot_password_url: string
  }
  /**
   * Google sign-in's confirmation link (card 28d69de0, slice 3): a Google address the shop cannot take as proof of a mailbox (anything but
   * gmail) is tied to the account only after this link is opened. The link goes to the storefront's confirmation page (the token in the
   * query; the page asks before anything is tied) and lives for `valid_minutes`. No order: `order_created_at` and `order_view_url` are null.
   */
  "google-link-confirm": CommonFacts & {
    confirm_url: string
    valid_minutes: number
  }
  /**
   * The notice that a Google sign-in was tied to the account (slice 3). `password_removed`: the account's never-verified password was removed
   * with the tie (someone else may have registered the address), and `password_url` is the "Elfelejtett jelszó" page where a new one is
   * set; the mail says it only then.
   */
  "google-linked": CommonFacts & {
    password_removed: boolean
    password_url: string
  }
  /**
   * The account's address confirmation (task megerositett-cim): the storefront's page with the signed token, and how many days it lives.
   * `customer_name` is null (the mail may reach somebody who asked for nothing); `order_created_at` and `order_view_url` are null.
   */
  "address-confirm": CommonFacts & {
    confirm_url: string
    valid_days: number
  }
}

/** The render request for one template. */
export type WebshopMailRenderRequest = {
  [T in WebshopMailTemplate]: {
    template: T
    facts_version: typeof WEBSHOP_MAIL_FACTS_VERSION
    facts: WebshopMailFactsOf[T]
  }
}[WebshopMailTemplate]

export const isWebshopMailTemplate = (value: string): value is WebshopMailTemplate =>
  (WEBSHOP_MAIL_TEMPLATES as readonly string[]).includes(value)

/** A status mail's template, from its status (`statusMailTemplate`). */
export const statusTemplateOf = (status: StatusMailStatus) => `order-status-${status}` as const

export const renderRequest = <T extends WebshopMailTemplate>(
  template: T,
  facts: WebshopMailFactsOf[T]
): WebshopMailRenderRequest =>
  ({ template, facts_version: WEBSHOP_MAIL_FACTS_VERSION, facts }) as WebshopMailRenderRequest

/**
 * The customer's name in the order of the mail's language: family name first in Hungarian (as the invoice writes it), given
 * name first in English ("Dear Smith John" was what an English buyer read, card acf45cd3). Null when the address carries neither.
 */
export const customerNameOf = (
  address: { first_name?: string | null; last_name?: string | null } | null | undefined,
  locale: OrderLocale = "hu"
): string | null => {
  const name = (locale === "en" ? [address?.first_name, address?.last_name] : [address?.last_name, address?.first_name])
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ")
  return name || null
}

/**
 * A name handed to a mail before its language is settled: the sender that knows the mail's ACTUAL language (the request's, and
 * the English switch) asks for it in that order. A plain string is used as it is (a name typed into a form).
 */
export type MailName = string | null | ((locale: OrderLocale) => string | null)

export const mailName = (name: MailName, locale: OrderLocale): string | null => (typeof name === "function" ? name(locale) : name)

/**
 * THE KEYS THE OS RECEIVES, PER BUILT-IN TYPE, AND A COMPILE-TIME GUARD.
 *
 * The facts reuse the builders' own input types, so a field added to one of
 * them (an OPTIONAL one too, which no sample would show) would reach the OS
 * silently. Each list below must equal its type's keys exactly, or this file
 * does not compile: change the list, raise `WEBSHOP_MAIL_FACTS_VERSION`, and
 * tell the OS side.
 */
export const WEBSHOP_MAIL_FACTS_CONTRACT = {
  // V2.6 (f4e4832b): `livestock_kinds` is optional and the OS's fact parser keeps only the keys it
  // knows, so an OS without the acclimatisation section ignores it: the version stays 1 and the two
  // sides deploy in either order (the same way `locale` was added)
  // `discount`, `gift_card`, `points_credit`, `original_total` (and a shipping row's `original_amount`): all optional, sent only
  // when there is something to show, and read tolerantly by the OS: version 1 stays
  // `digital` (card 125456f5): sent only for a gift-card order; an OS that does not know it drops it and renders as before
  // `store_pickup`: the same way, for an order collected in the shop
  // `refunded`: the same way, for money given back on an order that stands
  LoadedOrder: ["id", "display_id", "email", "total", "items", "shipping", "payment", "discount", "gift_card", "points_credit", "refunded", "digital", "store_pickup"],
  MailOrder: ["display_id", "items", "shipping", "total", "payment", "pickup", "livestock_kinds", "discount", "gift_card", "points_credit", "refunded", "digital", "store_pickup"],
  MailLine: ["title", "quantity", "total", "original_total"],
  ShippedMailFacts: [
    "display_id",
    "carrier",
    "destination_title",
    "destination_address",
    "gls_point",
    "tracking_number",
    "tracking_url",
    "items",
    "cod_amount",
    "foxpost_logo_url",
    // G3 (#490), both optional, added while v1 had not yet rendered a mail
    // anywhere (the switch off, the OS endpoint not merged): told to the OS
    // side, so v1 carries them from the start rather than a v2
    "gls_logo_url",
    "gls_point_type",
    // V3.3 S3 (69b5f2ef): optional, the OS parses it tolerantly (acropora-os #2373): version 1 stays
    "usage_guides",
    // MPL (card 0588e52b): optional, as the GLS ones; the OS parses tolerantly, version 1 stays
    "mpl_point",
    "mpl_point_type",
  ],
  RefundMailFacts: ["display_id", "amount", "refunded_total", "last4"],
} as const

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false
type Keys<T extends keyof typeof WEBSHOP_MAIL_FACTS_CONTRACT> = (typeof WEBSHOP_MAIL_FACTS_CONTRACT)[T][number]

// a `false` here means a type and its list above differ: see the comment above
export const WEBSHOP_MAIL_FACTS_CONTRACT_HOLDS: [
  Same<keyof LoadedOrder, Keys<"LoadedOrder">>,
  Same<keyof MailOrder, Keys<"MailOrder">>,
  Same<keyof MailLine, Keys<"MailLine">>,
  Same<keyof ShippedMailFacts, Keys<"ShippedMailFacts">>,
  Same<keyof RefundMailFacts, Keys<"RefundMailFacts">>,
] = [true, true, true, true, true]
