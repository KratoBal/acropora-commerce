import { BANK_TRANSFER_PROVIDER_ID } from "../../../../modules/acropora-transfer"
import { STRIPE_PROVIDER_ID } from "../../stripe-config"
import paymentSucceededMail from "../../../../subscribers/payment-succeeded-mail"
import { config as subscriberConfig } from "../../../../subscribers/payment-succeeded-mail"
import { notifyPaymentSucceeded } from "../payment-succeeded-mail"
import { type LoadedPayment, preparePaymentSucceededMail } from "../prepare"

const deliverShopMail = jest.fn()
jest.mock("../deliver", () => ({
  deliverShopMail: (...args: unknown[]) => deliverShopMail(...args),
}))
const loadPayment = jest.fn()
jest.mock("../operations", () => ({
  refundMailOperations: () => ({ loadPayment: (...args: unknown[]) => loadPayment(...args) }),
}))

/*
  WHAT TURNS THIS RED (card cdb171a9, Balázs's "Sikeres fizetés"). A mail for a cash on delivery or pay at the store payment; a transfer paid in parts
  called paid; a payment with no capture; no order or no address; the amount not the captures' sum; the same capture mailed twice (the key); the mail
  going without the OS renderer (it has no built-in text: it would be empty); the mail going with the mail switch off; a failure thrown instead of a
  result and a log line with an address in it; the subscriber on the wrong event.
*/
const ON = {
  ACROPORA_SHOP_ENV: "production",
  ACROPORA_WEBSHOP_MAIL: "on",
  GMAIL_WEBSHOP_CLIENT_ID: "a",
  GMAIL_WEBSHOP_CLIENT_SECRET: "b",
  GMAIL_WEBSHOP_REFRESH_TOKEN: "c",
  ACROPORA_WEBSHOP_MAIL_RENDERER: "os",
} as NodeJS.ProcessEnv

const payment = (over: Partial<LoadedPayment> = {}): LoadedPayment => ({
  id: "pay_1",
  provider_id: STRIPE_PROVIDER_ID,
  refunds: [],
  captures: [{ id: "cap_1", amount: 39400, created_at: "2026-12-17T09:00:00.000Z" }],
  captured_at: "2026-12-17T09:00:00.000Z",
  session_data: null,
  payment_data: null,
  order: { id: "order_1", display_id: 38, email: "vevo@example.hu" },
  ...over,
})
const deps = (loaded: LoadedPayment | null) => ({ loadPayment: async () => loaded })

describe("preparePaymentSucceededMail", () => {
  it("a card capture: the order's number and the amount paid, rendered by the OS, one key per capture", async () => {
    const result = await preparePaymentSucceededMail("pay_1", deps(payment()))
    expect(result).toMatchObject({
      action: "send",
      mail: {
        to: "vevo@example.hu",
        template: "payment-succeeded",
        idempotency_key: "payment-succeeded:cap_1",
        resource_id: "order_1",
        content: { subject: "", text: "", html: "" },
        render: { template: "payment-succeeded", facts: { display_id: 38, amount: 39400 } },
      },
    })
  })

  it("a gift-card order's facts say so (card 125456f5): the OS then speaks of no parcel", async () => {
    const order = { id: "order_1", display_id: 38, email: "vevo@example.hu", digital: true }
    const result = await preparePaymentSucceededMail("pay_1", deps(payment({ order })))
    expect(result).toMatchObject({ mail: { render: { facts: { display_id: 38, amount: 39400, digital: true } } } })
  })

  it("a card order charged in two parts gets two mails, each with ITS charge and its own key (not the running total)", async () => {
    const captures = [
      { id: "cap_1", amount: 10000, created_at: "2026-12-17T09:00:00.000Z" },
      { id: "cap_2", amount: 5400, created_at: "2026-12-17T10:00:00.000Z" },
    ]
    const result = await preparePaymentSucceededMail("pay_1", deps(payment({ captures })))
    expect(result).toMatchObject({ action: "send", mail: { idempotency_key: "payment-succeeded:cap_2", render: { facts: { amount: 5400 } } } })
  })

  it("a bank transfer's amount is the SUM of its captures (it is mailed once, when complete); the amount is a whole forint", async () => {
    const captures = [
      { id: "cap_1", amount: 10000.4, created_at: "2026-12-17T09:00:00.000Z" },
      { id: "cap_2", amount: 5400.3, created_at: "2026-12-17T10:00:00.000Z" },
    ]
    const result = await preparePaymentSucceededMail("pay_1", deps(payment({ provider_id: BANK_TRANSFER_PROVIDER_ID, captures })))
    expect(result).toMatchObject({ action: "send", mail: { render: { facts: { amount: 15401 } } } })
    // a card's fractional capture is rounded too (the OS refuses a fraction with a 422)
    const card = await preparePaymentSucceededMail(
      "pay_1",
      deps(payment({ captures: [{ id: "cap_1", amount: 39400.2, created_at: "2026-12-17T09:00:00.000Z" }] }))
    )
    expect(card).toMatchObject({ action: "send", mail: { render: { facts: { amount: 39400 } } } })
  })

  it("a bank transfer is mailed only when it is fully captured; paid in parts it waits", async () => {
    const transfer = { provider_id: BANK_TRANSFER_PROVIDER_ID }
    expect((await preparePaymentSucceededMail("p", deps(payment(transfer)))).action).toBe("send")
    expect(await preparePaymentSucceededMail("p", deps(payment({ ...transfer, captured_at: null })))).toEqual({
      action: "skip",
      reason: "partial_transfer",
    })
  })

  it.each([
    ["cash on delivery", { provider_id: "pp_acropora_cod" }, "not_card_or_transfer"],
    ["the default provider", { provider_id: "pp_system_default" }, "not_card_or_transfer"],
    ["no provider", { provider_id: null }, "not_card_or_transfer"],
    ["no capture", { captures: [] }, "no_capture"],
    ["a loader that reads no captures", { captures: undefined }, "no_capture"],
    ["no order", { order: null }, "order_missing"],
    ["no address", { order: { id: "order_1", display_id: 38, email: "  " } }, "no_email"],
  ])("%s: no mail (%s)", async (_name, over, reason) => {
    expect(await preparePaymentSucceededMail("p", deps(payment(over as Partial<LoadedPayment>)))).toEqual({ action: "skip", reason })
  })

  it("a payment that is not found: no mail", async () => {
    expect(await preparePaymentSucceededMail("p", deps(null))).toEqual({ action: "skip", reason: "payment_missing" })
  })
})

describe("notifyPaymentSucceeded", () => {
  const warnings: string[] = []
  const container = { resolve: () => ({ warn: (message: string) => warnings.push(message) }) } as never
  beforeEach(() => {
    deliverShopMail.mockReset().mockResolvedValue({ sent: true })
    loadPayment.mockReset().mockResolvedValue(payment())
    warnings.length = 0
  })

  it("delivers the prepared mail", async () => {
    expect(await notifyPaymentSucceeded(container, "pay_1", ON)).toEqual({ sent: true })
    expect(deliverShopMail.mock.calls[0][1]).toMatchObject({ template: "payment-succeeded", resource_id: "order_1" })
  })

  it("sends nothing without the mail switch or without the OS renderer (the mail has no built-in text)", async () => {
    expect(await notifyPaymentSucceeded(container, "pay_1", { ...ON, ACROPORA_WEBSHOP_MAIL: "" })).toEqual({ sent: false, reason: "mail_off" })
    expect(await notifyPaymentSucceeded(container, "pay_1", { ...ON, ACROPORA_WEBSHOP_MAIL_RENDERER: "" })).toEqual({
      sent: false,
      reason: "os_renderer_off",
    })
    expect(deliverShopMail).not.toHaveBeenCalled()
    expect(loadPayment).not.toHaveBeenCalled()
  })

  it("a skipped payment is a result, not a delivery", async () => {
    loadPayment.mockResolvedValue(payment({ provider_id: "pp_acropora_cod" }))
    expect(await notifyPaymentSucceeded(container, "pay_1", ON)).toEqual({ sent: false, reason: "not_card_or_transfer" })
    expect(deliverShopMail).not.toHaveBeenCalled()
  })

  it("an event the owner switched off, and a mail that waits for the OS, are named as such", async () => {
    deliverShopMail.mockResolvedValue({ sent: false, skipped: true, reason: "x" })
    expect(await notifyPaymentSucceeded(container, "pay_1", ON)).toEqual({ sent: false, reason: "event_off" })
    deliverShopMail.mockResolvedValue({ sent: false, queued: true, reason: "x" })
    expect(await notifyPaymentSucceeded(container, "pay_1", ON)).toEqual({ sent: false, reason: "queued" })
  })

  it("a failure is a result and a log line with the payment id and the error KIND, never an address", async () => {
    deliverShopMail.mockRejectedValue(new TypeError("vevo@example.hu bounced"))
    expect(await notifyPaymentSucceeded(container, "pay_1", ON)).toEqual({ sent: false, reason: "failed" })
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain("pay_1")
    expect(warnings[0]).toContain("TypeError")
    expect(warnings[0]).not.toContain("vevo@example.hu")
  })
})

describe("the subscriber", () => {
  it("listens to payment.captured and hands the payment id over", async () => {
    expect(subscriberConfig.event).toBe("payment.captured")
    deliverShopMail.mockReset().mockResolvedValue({ sent: true })
    loadPayment.mockReset().mockResolvedValue(payment())
    const previous = { ...process.env }
    Object.assign(process.env, ON)
    try {
      await paymentSucceededMail({ event: { data: { id: "pay_9" } }, container: { resolve: () => ({ warn: () => undefined }) } } as never)
      expect(loadPayment).toHaveBeenCalledWith("pay_9")
      await paymentSucceededMail({ event: { data: {} }, container: { resolve: () => ({ warn: () => undefined }) } } as never)
      expect(loadPayment).toHaveBeenCalledTimes(1)
    } finally {
      for (const key of Object.keys(ON)) key in previous ? (process.env[key] = previous[key]) : delete process.env[key]
    }
  })
})
