import {
  WEBSHOP_MAIL_FACTS_VERSION,
  WEBSHOP_MAIL_TEMPLATES,
  type WebshopMailFactsOf,
  customerNameOf,
  isWebshopMailTemplate,
  renderRequest,
} from "../facts"
import type { LoadedOrder } from "../prepare"

/**
 * THE FACTS ARE A CONTRACT WITH THE OS (nautilus 26557). What must fail: a
 * key added, renamed or dropped in what the OS receives without the version
 * and this list changing with it; a template outside the ten; the name in the
 * wrong order.
 *
 * IF THIS IS RED BECAUSE A BUILDER'S INPUT CHANGED: the OS reads these keys.
 * Raise `WEBSHOP_MAIL_FACTS_VERSION`, update this list, and tell the OS side
 * (its render endpoint answers 400 to another version).
 */
const order: LoadedOrder = {
  id: "order_1",
  display_id: 45,
  email: "vevo@example.test",
  total: 4950,
  items: [{ title: "Hanna", quantity: 1, total: 3800 }],
  shipping: [{ name: "GLS csomagpont", amount: 1150 }],
  payment: "ONLINE_CARD",
}
const common = {
  customer_name: "Teszt Elek",
  order_created_at: "2026-10-05T10:00:00.000Z",
  locale: "hu" as const,
  order_view_url: "https://shop.example.test/hu/rendeles-megtekintese",
}

const samples: { [T in keyof WebshopMailFactsOf]: WebshopMailFactsOf[T] } = {
  "order-placed": {
    ...common,
    orders: [{ display_id: 45, items: order.items, shipping: order.shipping, total: 4950, payment: "COD", pickup: false }],
    legal_version: "unas-shop-2026-09-29",
  },
  "order-status-confirmed": { ...common, order },
  "order-status-out_for_delivery": { ...common, order },
  "order-status-ready_for_pickup": { ...common, order },
  "order-status-closed": { ...common, order },
  "order-status-stocking": { ...common, order },
  "order-status-closed_unsuccessfully": { ...common, order, refunds: [{ kind: "card", amount: 4950, done: true }] },
  "order-shipped": {
    ...common,
    shipped: {
      display_id: 45,
      carrier: "gls",
      destination_title: "Pont",
      destination_address: "1011 Budapest, X",
      gls_point: true,
      tracking_number: "GLS1",
      tracking_url: null,
      items: [{ title: "Hanna", quantity: 1 }],
      cod_amount: null,
      foxpost_logo_url: null,
    },
  },
  "order-payment-delayed": { ...common, order, amount: 4950, pickup_display_id: null },
  "order-payment-link": { ...common, order, url: "https://shop.example.test/x", expires_at: "2026-10-12T10:00:00.000Z", amount: 4950, pickup: null },
  "order-payment-reminder": { ...common, order, url: "https://shop.example.test/x", expires_at: "2026-10-12T10:00:00.000Z", amount: 4950, pickup: null },
  "payment-refunded": { ...common, refund: { display_id: 45, amount: 1000, refunded_total: 1000, last4: "4242" } },
  "order-split": { ...common, order, split_order: { ...order, id: "order_split", display_id: 46 }, payment: "card" },
  "problem-report-received": { ...common, display_id: 45, report_id: "ordprb_01ABC" },
  "withdrawal-received": {
    ...common,
    display_id: 45,
    withdrawal_id: "ordwdr_01ABC",
    declared_name: "Kiss Anna",
    item_ids: ["item_1"],
    received_at: "2026-11-05T18:00:00.000Z",
  },
  "newsletter-confirm": {
    customer_name: "Kiss Anna",
    order_created_at: null,
    locale: "hu",
    order_view_url: null,
    confirm_url: "https://shop.example.test/hu/hirlevel/megerosites?token=x",
    unsubscribe_url: "https://shop.example.test/hu/hirlevel/leiratkozas?token=y",
    expires_at: "2026-11-16T15:00:00.000Z",
  },
  "stock-alert-confirm": {
    customer_name: null,
    order_created_at: null,
    locale: "hu",
    order_view_url: null,
    confirm_url: "https://shop.example.test/hu/ertesites/megerosites?token=x",
    unsubscribe_url: "https://shop.example.test/hu/ertesites/leiratkozas?token=y",
    expires_at: "2026-11-16T15:00:00.000Z",
    subject_label: "Acropora abrolhosensis",
  },
  "password-reset": {
    customer_name: "Kiss Anna",
    order_created_at: null,
    locale: "hu",
    order_view_url: null,
    reset_url: "https://shop.example.test/hu/uj-jelszo?token=x",
    valid_minutes: 15,
  },
  "google-link-confirm": {
    customer_name: "Kiss Anna",
    order_created_at: null,
    locale: "hu",
    order_view_url: null,
    confirm_url: "https://shop.example.test/hu/auth/google/megerosites?token=x",
    valid_minutes: 30,
  },
  "address-confirm": {
    customer_name: null,
    order_created_at: null,
    locale: "hu",
    order_view_url: null,
    confirm_url: "https://shop.example.test/hu/email-megerosites?token=x",
    valid_days: 7,
  },
  "google-linked": {
    customer_name: "Kiss Anna",
    order_created_at: null,
    locale: "hu",
    order_view_url: null,
    password_removed: true,
    password_url: "https://shop.example.test/hu/elfelejtett-jelszo",
  },
  "unas-closing": {
    customer_name: "Kiss Anna",
    order_created_at: null,
    locale: "hu",
    order_view_url: null,
    new_shop_url: "https://shop.example.test/hu/",
    forgot_password_url: "https://shop.example.test/hu/elfelejtett-jelszo",
    closes_at: "2027-02-15",
  },
  "unas-password-setup": {
    customer_name: "Kiss Anna",
    order_created_at: null,
    locale: "hu",
    order_view_url: null,
    new_shop_url: "https://shop.example.test/hu/",
    forgot_password_url: "https://shop.example.test/hu/elfelejtett-jelszo",
  },
  // the payment reached us (card cdb171a9): the order's number and the amount paid, the common keys from the order
  "payment-succeeded": {
    customer_name: "Kiss Anna",
    order_created_at: "2026-12-17T08:00:00.000Z",
    locale: "hu",
    order_view_url: null,
    display_id: 38,
    amount: 39400,
  },
  // the account's mails (card cdb171a9): no order behind them (the common order keys null)
  "customer-registered": {
    customer_name: "Kiss Márta",
    order_created_at: null,
    locale: "hu",
    order_view_url: null,
    customer: {
      name: "Kiss Márta",
      email: "marta@example.test",
      phone: "+36 20 123 4567",
      billing: { name: "Kiss Márta", company: "Minta Kft.", tax_id: "12345678-1-42", line1: "Minta utca 12.", postal_code: "1111", city: "Budapest", country: "Magyarország" },
      shipping: null,
    },
    loyalty_points: 500,
  },
  "customer-updated": {
    customer_name: "Kiss Márta",
    order_created_at: null,
    locale: "hu",
    order_view_url: null,
    customer: {
      name: "Kiss Márta",
      email: "marta@example.test",
      phone: "+36 20 123 4567",
      billing: { name: "Kiss Márta", company: "Minta Kft.", tax_id: "12345678-1-42", line1: "Minta utca 12.", postal_code: "1111", city: "Budapest", country: "Magyarország" },
      shipping: null,
    },
  },
  "password-changed": {
    customer_name: "Kiss Márta",
    order_created_at: null,
    locale: "hu",
    order_view_url: null,
    forgot_password_url: "https://shop.example.test/hu/elfelejtett-jelszo",
  },
  "newsletter-unsubscribed": { customer_name: null, order_created_at: null, locale: "hu", order_view_url: null },
  "customer-deleted": { customer_name: null, order_created_at: null, locale: "hu", order_view_url: null },
  // the card refused at the checkout (card cdb171a9): no order, the cart's page and the cart's total
  "payment-failed": {
    customer_name: "Kiss Márta",
    order_created_at: null,
    locale: "hu",
    order_view_url: null,
    retry_url: "https://shop.example.test/hu/cart",
    amount: 39400,
  },
  "stock-alert-arrival": {
    customer_name: null,
    order_created_at: null,
    locale: "hu",
    order_view_url: null,
    subject_label: "Acropora abrolhosensis",
    product_title: "Acropora abrolhosensis ULTRA",
    product_url: "https://shop.example.test/hu/termek/acropora-abrolhosensis-ultra",
    unsubscribe_url: "https://shop.example.test/hu/ertesites/leiratkozas?token=y",
  },
}

const keysOf = (value: unknown): string[] =>
  value && typeof value === "object" && !Array.isArray(value) ? Object.keys(value).sort() : []

// THE CONTRACT: the top-level keys of each template's facts, and the inner objects' keys
const CONTRACT: Record<string, Record<string, string[]>> = {
  "order-placed": { "": ["customer_name", "legal_version", "locale", "order_created_at", "order_view_url", "orders"], "orders[0]": ["display_id", "items", "payment", "pickup", "shipping", "total"] },
  "order-status-confirmed": { "": ["customer_name", "locale", "order", "order_created_at", "order_view_url"] },
  "order-status-out_for_delivery": { "": ["customer_name", "locale", "order", "order_created_at", "order_view_url"] },
  "order-status-ready_for_pickup": { "": ["customer_name", "locale", "order", "order_created_at", "order_view_url"] },
  "order-status-closed": { "": ["customer_name", "locale", "order", "order_created_at", "order_view_url"] },
  "order-status-stocking": { "": ["customer_name", "locale", "order", "order_created_at", "order_view_url"] },
  // what goes back, part by part (card 3d48e648): the OS words each `kind`, so the names and the two states are the contract too
  "order-status-closed_unsuccessfully": { "": ["customer_name", "locale", "order", "order_created_at", "order_view_url", "refunds"], "refunds[0]": ["amount", "done", "kind"] },
  "order-shipped": {
    "": ["customer_name", "locale", "order_created_at", "order_view_url", "shipped"],
    shipped: ["carrier", "cod_amount", "destination_address", "destination_title", "display_id", "foxpost_logo_url", "gls_point", "items", "tracking_number", "tracking_url"],
  },
  "order-payment-delayed": { "": ["amount", "customer_name", "locale", "order", "order_created_at", "order_view_url", "pickup_display_id"] },
  "order-payment-link": { "": ["amount", "customer_name", "expires_at", "locale", "order", "order_created_at", "order_view_url", "pickup", "url"] },
  "order-payment-reminder": { "": ["amount", "customer_name", "expires_at", "locale", "order", "order_created_at", "order_view_url", "pickup", "url"] },
  "payment-refunded": { "": ["customer_name", "locale", "order_created_at", "order_view_url", "refund"], refund: ["amount", "display_id", "last4", "refunded_total"] },
  // the acknowledgement of a problem report: the number and the case reference, nothing of the report itself
  "problem-report-received": { "": ["customer_name", "display_id", "locale", "order_created_at", "order_view_url", "report_id"] },
  // the acknowledgement of a withdrawal declaration: what was declared and when it was received, no wording
  "withdrawal-received": {
    "": ["customer_name", "declared_name", "display_id", "item_ids", "locale", "order_created_at", "order_view_url", "received_at", "withdrawal_id"],
  },
  // the newsletter's confirmation: the two links and the link's end; the common keys too (no order: null)
  "newsletter-confirm": {
    "": ["confirm_url", "customer_name", "expires_at", "locale", "order_created_at", "order_view_url", "unsubscribe_url"],
  },
  // the stock alert's confirmation ("Szólj, ha jön hasonló"): the newsletter's keys and what was signed up for
  "stock-alert-confirm": {
    "": ["confirm_url", "customer_name", "expires_at", "locale", "order_created_at", "order_view_url", "subject_label", "unsubscribe_url"],
  },
  // the stock alert's arrival: what was waited for, the piece that came and its page, and the leaving link
  "stock-alert-arrival": {
    "": ["customer_name", "locale", "order_created_at", "order_view_url", "product_title", "product_url", "subject_label", "unsubscribe_url"],
  },
  // the customer's password-reset link (card 7bfca4eb): the link with the token and how long it lives; the common keys too (no order: null)
  "password-reset": {
    "": ["customer_name", "locale", "order_created_at", "order_view_url", "reset_url", "valid_minutes"],
  },
  // Google sign-in's confirmation link (card 28d69de0, slice 3): the link with the token and how long it lives; the common keys too (no order: null)
  "google-link-confirm": {
    "": ["confirm_url", "customer_name", "locale", "order_created_at", "order_view_url", "valid_minutes"],
  },
  // the account's address confirmation: the link and its days, and the common keys (no name: null)
  "address-confirm": {
    "": ["confirm_url", "customer_name", "locale", "order_created_at", "order_view_url", "valid_days"],
  },
  // the notice of the tie: whether a never-verified password was removed, and the page where a new one is set
  "google-linked": {
    "": ["customer_name", "locale", "order_created_at", "order_view_url", "password_removed", "password_url"],
  },
  // the old shop's closing (V1 K6, slice 3): the forgot-password page and the day; the common keys too (no order: null)
  "unas-closing": {
    "": ["closes_at", "customer_name", "forgot_password_url", "locale", "new_shop_url", "order_created_at", "order_view_url"],
  },
  "unas-password-setup": {
    "": ["customer_name", "forgot_password_url", "locale", "new_shop_url", "order_created_at", "order_view_url"],
  },
  "payment-succeeded": { "": ["amount", "customer_name", "display_id", "locale", "order_created_at", "order_view_url"] },
  "customer-registered": {
    "": ["customer", "customer_name", "locale", "loyalty_points", "order_created_at", "order_view_url"],
    customer: ["billing", "email", "name", "phone", "shipping"],
  },
  "customer-updated": {
    "": ["customer", "customer_name", "locale", "order_created_at", "order_view_url"],
    customer: ["billing", "email", "name", "phone", "shipping"],
  },
  "password-changed": { "": ["customer_name", "forgot_password_url", "locale", "order_created_at", "order_view_url"] },
  "newsletter-unsubscribed": { "": ["customer_name", "locale", "order_created_at", "order_view_url"] },
  "customer-deleted": { "": ["customer_name", "locale", "order_created_at", "order_view_url"] },
  "payment-failed": { "": ["amount", "customer_name", "locale", "order_created_at", "order_view_url", "retry_url"] },
  "order-split": {
    "": ["customer_name", "locale", "order", "order_created_at", "order_view_url", "payment", "split_order"],
    split_order: ["display_id", "email", "id", "items", "payment", "shipping", "total"],
  },
}
const ORDER_KEYS = ["display_id", "email", "id", "items", "payment", "shipping", "total"]

describe("the webshop mail facts", () => {
  it("thirty-one templates (the twentieth: the old shop's closing, V1 K6; the twenty-first: the payment succeeded; the twenty-second and third: the Készletezés alatt and Sikertelenül lezárt status mails; the twenty-fourth to seventh: the account's mails; the twenty-eighth: the account deleted; the twenty-ninth: the card refused, card cdb171a9; the thirtieth: the password setup; the thirty-first: the address confirmation), version 1", () => {
    expect(WEBSHOP_MAIL_TEMPLATES).toHaveLength(31)
    expect(WEBSHOP_MAIL_FACTS_VERSION).toBe(1)
    expect(Object.keys(samples).sort()).toEqual([...WEBSHOP_MAIL_TEMPLATES].sort())
    expect(isWebshopMailTemplate("order-shipped")).toBe(true)
    expect(isWebshopMailTemplate("order-status-stocking")).toBe(true)
    expect(isWebshopMailTemplate("order-status-pending_processing")).toBe(false)
  })

  it("each template's keys are the contract", () => {
    for (const template of WEBSHOP_MAIL_TEMPLATES) {
      const request = renderRequest(template, samples[template] as never)
      expect(keysOf(request)).toEqual(["facts", "facts_version", "template"])
      expect(request.facts_version).toBe(1)
      const facts = request.facts as Record<string, unknown>
      for (const [path, keys] of Object.entries(CONTRACT[template])) {
        const at =
          path === "" ? facts : path.endsWith("[0]") ? (facts[path.slice(0, -3)] as unknown[])[0] : facts[path]
        expect([template, path, keysOf(at)]).toEqual([template, path, keys])
      }
      if ("order" in facts) expect([template, keysOf(facts.order)]).toEqual([template, ORDER_KEYS])
    }
  })

  it("the name is family name first, from the billing address", () => {
    expect(customerNameOf({ first_name: "Elek", last_name: "Teszt" })).toBe("Teszt Elek")
    expect(customerNameOf({ first_name: " ", last_name: null })).toBeNull()
    // the English mail greets given name first
    expect(customerNameOf({ first_name: "Elek", last_name: "Teszt" }, "en")).toBe("Elek Teszt")
    expect(customerNameOf(null)).toBeNull()
  })
})
