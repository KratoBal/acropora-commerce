import { ATTEMPT_LIMITS, paymentFailedAttempts } from "../../../../api/attempt-limits"
import middlewares from "../../../../api/middlewares"
import { POST } from "../../../../api/store/carts/[id]/payment-failed/route"
import { STRIPE_PROVIDER_ID } from "../../stripe-config"
import { failedAttemptOf, notifyPaymentFailed, type PaymentFailedCart } from "../payment-failed-mail"

const deliverShopMail = jest.fn()
jest.mock("../deliver", () => ({ deliverShopMail: (...args: unknown[]) => deliverShopMail(...args) }))
// the route builds its cart reader from the container; the spec hands it one (everything else of the module is the real one)
const cartOperationsMock = jest.fn()
jest.mock("../payment-failed-mail", () => ({
  ...jest.requireActual("../payment-failed-mail"),
  cartOperations: (...args: unknown[]) => cartOperationsMock(...args),
}))

/*
  WHAT TURNS THIS RED (card cdb171a9; Balázs's UNAS text 8). A mail on the browser's word alone (a cart whose Stripe intent did NOT fail, whose retry succeeded or is
  processing, or that has no card session); a mail the same attempt twice (the key carries the attempt's charge); a mail with no way back (no storefront address) or
  a made-up amount; the route answering differently when a mail did or did not go (it tells a caller about the cart), awaiting the mail, or running without
  the per-cart limit; a throw instead of a result and a log line with an address in it.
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

const cart = (over: Partial<PaymentFailedCart> = {}): PaymentFailedCart => ({
  id: "cart_1",
  email: "vevo@example.hu",
  total: 39400,
  name: "Kiss Márta",
  intent_ids: ["pi_ABC123"],
  ...over,
})
const failedBody = (over: Record<string, unknown> = {}) => ({
  id: "pi_ABC123",
  status: "requires_payment_method",
  latest_charge: "ch_777",
  last_payment_error: { code: "card_declined" },
  ...over,
})

const warnings: string[] = []
const container = { resolve: () => ({ warn: (message: string) => warnings.push(message) }) } as never
const loadCart = jest.fn()
const readIntent = jest.fn()
const deps = () => ({ loadCart, readIntent })

beforeEach(() => {
  deliverShopMail.mockReset().mockResolvedValue({ sent: true })
  loadCart.mockReset().mockResolvedValue(cart())
  readIntent.mockReset().mockResolvedValue({ status: 200, body: failedBody() })
  warnings.length = 0
})

describe("failedAttemptOf (what Stripe must say)", () => {
  it("an error recorded AND the intent waiting for a new payment method; the key is the attempt's charge, else the error code", () => {
    expect(failedAttemptOf(failedBody())).toEqual({ key: "pi_ABC123:ch_777" })
    expect(failedAttemptOf(failedBody({ latest_charge: null }))).toEqual({ key: "pi_ABC123:card_declined" })
    expect(failedAttemptOf(failedBody({ latest_charge: null, last_payment_error: {} }))).toEqual({ key: "pi_ABC123:error" })
  })

  it.each([
    ["no error recorded", { last_payment_error: null }],
    ["a retry that succeeded", { status: "succeeded" }],
    ["a retry that is processing", { status: "processing" }],
    ["a held card", { status: "requires_capture" }],
    ["the customer must act (3-D Secure open)", { status: "requires_action" }],
    ["a cancelled intent", { status: "canceled" }],
  ])("%s: not a failure", (_name, over) => {
    expect(failedAttemptOf(failedBody(over))).toBeNull()
  })

  it("nothing readable: not a failure", () => {
    expect(failedAttemptOf(null)).toBeNull()
    expect(failedAttemptOf("x")).toBeNull()
  })
})

describe("notifyPaymentFailed", () => {
  it("a failure Stripe recorded: the OS-rendered mail with the cart's page and total, keyed by the attempt", async () => {
    expect(await notifyPaymentFailed(container, "cart_1", deps(), ON)).toEqual({ sent: true })
    expect(readIntent).toHaveBeenCalledWith("payment_intents/pi_ABC123")
    expect(deliverShopMail.mock.calls[0][1]).toMatchObject({
      to: "vevo@example.hu",
      template: "payment-failed",
      idempotency_key: "payment-failed:pi_ABC123:ch_777",
      resource_id: "cart_1",
      content: { subject: "", text: "", html: "" },
      render: { template: "payment-failed", facts: { retry_url: "https://shop.example.test/hu/cart", amount: 39400 } },
      common: { customer_name: "Kiss Márta", order_created_at: null, locale: "hu", order_view_url: null },
    })
  })

  it("the cart's total unreadable: the amount is null, never invented", async () => {
    loadCart.mockResolvedValue(cart({ total: null }))
    await notifyPaymentFailed(container, "cart_1", deps(), ON)
    expect(deliverShopMail.mock.calls[0][1].render.facts.amount).toBeNull()
  })

  it("a shared split payment names two intents: the first failed one is the attempt", async () => {
    loadCart.mockResolvedValue(cart({ intent_ids: ["pi_OK1", "pi_ABC123"] }))
    readIntent.mockImplementation(async (path: string) =>
      path.endsWith("pi_OK1") ? { status: 200, body: failedBody({ id: "pi_OK1", last_payment_error: null }) } : { status: 200, body: failedBody() }
    )
    expect(await notifyPaymentFailed(container, "cart_1", deps(), ON)).toEqual({ sent: true })
    expect(deliverShopMail.mock.calls[0][1].idempotency_key).toBe("payment-failed:pi_ABC123:ch_777")
  })

  it.each([
    ["a cart that is gone", () => loadCart.mockResolvedValue(null), "cart_missing"],
    ["a cart with no address", () => loadCart.mockResolvedValue(cart({ email: null })), "no_email"],
    ["a cart with no card session", () => loadCart.mockResolvedValue(cart({ intent_ids: [] })), "no_card_session"],
    ["an intent that did not fail", () => readIntent.mockResolvedValue({ status: 200, body: failedBody({ status: "succeeded" }) }), "not_failed"],
    ["Stripe that cannot be read", () => readIntent.mockResolvedValue({ status: 500, body: null }), "stripe_unreadable"],
  ])("%s: no mail (%s)", async (_name, arrange, reason) => {
    arrange()
    expect(await notifyPaymentFailed(container, "cart_1", deps(), ON)).toEqual({ sent: false, reason })
    expect(deliverShopMail).not.toHaveBeenCalled()
  })

  it("the gates come before any read: mail off, the OS renderer off, no storefront address", async () => {
    expect(await notifyPaymentFailed(container, "cart_1", deps(), { ...ON, ACROPORA_WEBSHOP_MAIL: "" })).toEqual({ sent: false, reason: "mail_off" })
    expect(await notifyPaymentFailed(container, "cart_1", deps(), { ...ON, ACROPORA_WEBSHOP_MAIL_RENDERER: "" })).toEqual({
      sent: false,
      reason: "os_renderer_off",
    })
    expect(loadCart).not.toHaveBeenCalled()
    expect(await notifyPaymentFailed(container, "cart_1", deps(), { ...ON, ACROPORA_STOREFRONT_URL: "" })).toEqual({
      sent: false,
      reason: "no_storefront_url",
    })
    expect(deliverShopMail).not.toHaveBeenCalled()
  })

  it("an event switched off and a mail waiting for the OS are named as such", async () => {
    deliverShopMail.mockResolvedValue({ sent: false, skipped: true, reason: "x" })
    expect(await notifyPaymentFailed(container, "cart_1", deps(), ON)).toEqual({ sent: false, reason: "event_off" })
    deliverShopMail.mockResolvedValue({ sent: false, queued: true, reason: "x" })
    expect(await notifyPaymentFailed(container, "cart_1", deps(), ON)).toEqual({ sent: false, reason: "queued" })
  })

  it("a failure is a result and a log line with the cart id and the error KIND, never an address", async () => {
    deliverShopMail.mockRejectedValue(new TypeError("vevo@example.hu bounced"))
    expect(await notifyPaymentFailed(container, "cart_1", deps(), ON)).toEqual({ sent: false, reason: "failed" })
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain("cart_1")
    expect(warnings[0]).toContain("TypeError")
    expect(warnings[0]).not.toContain("vevo@example.hu")
  })

  it("the provider the intents are read for is Stripe's", async () => {
    expect(STRIPE_PROVIDER_ID).toBe("pp_stripe_stripe")
  })
})

describe("the route and its limit", () => {
  const call = async (env: Record<string, string | undefined>) => {
    const previous = { ...process.env }
    Object.assign(process.env, env)
    try {
      const res = { json: jest.fn() }
      await POST({ params: { id: "cart_1" }, scope: container } as never, res as never)
      return res
    } finally {
      for (const key of Object.keys(env)) {
        if (previous[key] === undefined) delete process.env[key]
        else process.env[key] = previous[key]
      }
    }
  }

  it("answers { ok: true } whatever happens, with or without a Stripe key", async () => {
    expect((await call({ STRIPE_API_KEY: "sk_test_x" })).json).toHaveBeenCalledWith({ ok: true })
    expect((await call({ STRIPE_API_KEY: "" })).json).toHaveBeenCalledWith({ ok: true })
  })

  it("reads the cart and Stripe BEFORE it answers, and does not wait for the delivery (the rejoin drops the sessions right after)", async () => {
    const order: string[] = []
    let finishDelivery: (() => void) | undefined
    deliverShopMail.mockImplementation(() => new Promise((resolve) => (finishDelivery = () => (order.push("delivered"), resolve({ sent: true })))))
    const fetchMock = jest.spyOn(global, "fetch").mockImplementation((async () => {
      order.push("stripe read")
      return { status: 200, text: async () => JSON.stringify(failedBody()) }
    }) as never)
    cartOperationsMock.mockReturnValue({ loadCart: async () => (order.push("cart read"), cart()) })
    const res = await call({ ...ON, STRIPE_API_KEY: "sk_test_x" })
    order.push("answered")
    finishDelivery?.()
    expect(res.json).toHaveBeenCalledWith({ ok: true })
    expect(order.slice(0, 3)).toEqual(["cart read", "stripe read", "answered"])
    fetchMock.mockRestore()
  })

  it("is counted per cart before the route: five in fifteen minutes", () => {
    expect(ATTEMPT_LIMITS.paymentFailedPerCart).toEqual({ max: 5, windowMs: 15 * 60 * 1000 })
    // defineMiddlewares turns `method` into `methods`
    const route = middlewares.routes?.find(
      (entry) => entry.matcher === "/store/carts/:id/payment-failed" && (entry as { methods?: string[] }).methods?.includes("POST")
    )
    expect(route).toBeDefined()
    expect(route?.middlewares).toContain(paymentFailedAttempts)
  })
})
