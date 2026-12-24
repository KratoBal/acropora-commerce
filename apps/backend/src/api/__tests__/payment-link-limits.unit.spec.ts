import { signPaymentLink } from "../../workflows/utils/order-payment/link-token"
import {
  ATTEMPT_LIMITS,
  TOO_MANY_ATTEMPTS,
  paymentLinkCompleteAttempts,
  paymentLinkKeyOf,
  paymentLinkReadAttempts,
  paymentLinkSessionAttempts,
} from "../attempt-limits"
import { setRateLimitStore } from "../../modules/rate-limit/store"
import middlewares from "../middlewares"

const SECRET = "s".repeat(40)

const tokenFor = (order: string, expiresAt = Date.now() + 3_600_000) =>
  signPaymentLink(
    {
      order_id: order,
      collection_id: `col_${order}`,
      amount: 12_000,
      expires_at: expiresAt,
    },
    SECRET,
  )

const call = async (mw: (...a: never[]) => unknown, token: string) => {
  const res = {
    statusCode: 0,
    sent: undefined as unknown,
    status(code: number) {
      this.statusCode = code
      return this
    },
    json(b: unknown) {
      this.sent = b
    },
  }
  const next = jest.fn()
  await (mw as (req: unknown, res: unknown, next: unknown) => unknown)(
    { params: { token } },
    res,
    next,
  )
  return { res, next }
}

/*
  THE PAYMENT LINK'S ATTEMPT LIMITS (B56, 2026-12-06). The token is signed (HMAC), so it cannot be guessed; what the limit
  holds is a REAL link that is hammered or replayed: the Stripe session and the completion cost something.
  MI PIROSIT: ha a limit nem fogna meg a sokadik hivast ugyanarra a rendelesre; ha egy hamis (alairatlan) token elfogyasztana
  barmilyen keretet, vagy kulcsot hozna letre; ha a ket rendeles egy keretet hasznalna; ha az olvasas, a session es a
  completion egy szamlalon osztozna; ha a titok hianyaban a limit eldobna egy kerest a route sajat valasza helyett; ha az
  utvonalak kozul valamelyikrol lemarad a limit a middlewares.ts-ben.
*/
describe("the payment link limits", () => {
  const saved = { ...process.env }
  beforeEach(() => {
    process.env.ACROPORA_PAYMENT_LINK_SECRET = SECRET
    process.env.ACROPORA_STOREFRONT_URL = "https://shop.example"
  })
  afterEach(() => {
    process.env = { ...saved }
  })

  it("the session: the set number per order, then 429", async () => {
    const token = tokenFor("order_a")
    for (let i = 0; i < ATTEMPT_LIMITS.paymentLinkSessionPerOrder.max; i++)
      expect(
        (await call(paymentLinkSessionAttempts, token)).next,
      ).toHaveBeenCalledTimes(1)
    const refused = await call(paymentLinkSessionAttempts, token)
    expect(refused.next).not.toHaveBeenCalled()
    expect(refused.res.statusCode).toBe(429)
    expect(refused.res.sent).toEqual(TOO_MANY_ATTEMPTS)
  })

  it("a NEW link for the same order shares the order's allowance; another order has its own", async () => {
    // the order is the key, not the token string: a re-issued link (a different deadline) is the same order
    for (let i = 0; i < ATTEMPT_LIMITS.paymentLinkCompletePerOrder.max; i++)
      await call(
        paymentLinkCompleteAttempts,
        tokenFor("order_b", Date.now() + 3_600_000 + i),
      )
    expect(
      (
        await call(
          paymentLinkCompleteAttempts,
          tokenFor("order_b", Date.now() + 7_200_000),
        )
      ).res.statusCode,
    ).toBe(429)
    expect(
      (await call(paymentLinkCompleteAttempts, tokenFor("order_c"))).next,
    ).toHaveBeenCalledTimes(1)
  })

  it("the read, the session and the completion are counted apart", async () => {
    const token = tokenFor("order_d")
    for (let i = 0; i < ATTEMPT_LIMITS.paymentLinkSessionPerOrder.max; i++)
      await call(paymentLinkSessionAttempts, token)
    expect((await call(paymentLinkSessionAttempts, token)).res.statusCode).toBe(
      429,
    )
    expect(
      (await call(paymentLinkReadAttempts, token)).next,
    ).toHaveBeenCalledTimes(1)
    expect(
      (await call(paymentLinkCompleteAttempts, token)).next,
    ).toHaveBeenCalledTimes(1)
  })

  it("in the shared (Redis) store the three limits count under three names, keyed by the order", async () => {
    // in memory every limit is its own instance, so only the shared store can show a name that two limits would share
    const hits: string[] = []
    setRateLimitStore({
      hit: async ({ name, key }: { name: string; key: string }) => {
        hits.push(`${name}:${key}`)
        return true
      },
      count: async () => 1,
      giveBack: async () => {},
    })
    try {
      const token = tokenFor("order_g")
      await call(paymentLinkReadAttempts, token)
      await call(paymentLinkSessionAttempts, token)
      await call(paymentLinkCompleteAttempts, token)
    } finally {
      setRateLimitStore(null)
    }
    expect(hits).toEqual([
      "paymentLinkReadPerOrder:order_g",
      "paymentLinkSessionPerOrder:order_g",
      "paymentLinkCompletePerOrder:order_g",
    ])
  })

  it("the read is wider than the session and the completion", () => {
    expect(ATTEMPT_LIMITS.paymentLinkReadPerOrder.max).toBeGreaterThan(
      ATTEMPT_LIMITS.paymentLinkSessionPerOrder.max,
    )
    expect(ATTEMPT_LIMITS.paymentLinkReadPerOrder.max).toBeGreaterThan(
      ATTEMPT_LIMITS.paymentLinkCompletePerOrder.max,
    )
  })

  it("a token this server did not sign gets no key and goes through to the route's own 404 (it eats no allowance)", async () => {
    const forged = signPaymentLink(
      {
        order_id: "order_e",
        collection_id: "col_e",
        amount: 1,
        expires_at: Date.now() + 1000,
      },
      "x".repeat(40),
    )
    expect(paymentLinkKeyOf({ params: { token: forged } } as never)).toBeNull()
    for (let i = 0; i < ATTEMPT_LIMITS.paymentLinkSessionPerOrder.max * 3; i++)
      expect(
        (await call(paymentLinkSessionAttempts, forged)).next,
      ).toHaveBeenCalledTimes(1)
    // and the real order of the same name is untouched
    for (let i = 0; i < ATTEMPT_LIMITS.paymentLinkSessionPerOrder.max; i++)
      expect(
        (await call(paymentLinkSessionAttempts, tokenFor("order_e"))).next,
      ).toHaveBeenCalledTimes(1)
  })

  it("garbage tokens (cut, empty, huge) give no key", () => {
    for (const token of ["", "abc", "a.b.c", "x".repeat(5000), undefined])
      expect(paymentLinkKeyOf({ params: { token } } as never)).toBeNull()
  })

  it("without the secret configured nothing is counted (the route refuses such a call itself)", async () => {
    delete process.env.ACROPORA_PAYMENT_LINK_SECRET
    const token = tokenFor("order_f")
    for (let i = 0; i < ATTEMPT_LIMITS.paymentLinkSessionPerOrder.max * 2; i++)
      expect(
        (await call(paymentLinkSessionAttempts, token)).next,
      ).toHaveBeenCalledTimes(1)
  })
})

describe("the payment link wiring", () => {
  const routeOf = (matcher: string, method: string) =>
    middlewares.routes?.find(
      (r) =>
        r.matcher === matcher &&
        (
          (r as { methods?: string[] }).methods ?? [
            (r as { method?: string }).method,
          ]
        ).includes(method as never),
    )

  it.each([
    ["/store/order-payment/:token", "GET", paymentLinkReadAttempts],
    ["/store/order-payment/:token/session", "POST", paymentLinkSessionAttempts],
    [
      "/store/order-payment/:token/complete",
      "POST",
      paymentLinkCompleteAttempts,
    ],
  ] as const)("guards %s %s", (matcher, method, guard) => {
    expect(routeOf(matcher, method)?.middlewares).toContain(guard)
  })

  it("the limit runs before the body is validated (the POSTs keep their validator after it)", () => {
    for (const matcher of [
      "/store/order-payment/:token/session",
      "/store/order-payment/:token/complete",
    ]) {
      const list = routeOf(matcher, "POST")?.middlewares ?? []
      expect(list.length).toBe(2)
      expect([
        paymentLinkSessionAttempts,
        paymentLinkCompleteAttempts,
      ]).toContain(list[0])
    }
  })
})
