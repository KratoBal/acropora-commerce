import {
  ATTEMPT_LIMITS,
  adminResetAttempts,
  customerResetAttempts,
  adminSignInAttempts,
  TOO_MANY_ATTEMPTS,
  GUEST_ROUTES_CLOSED,
  addressKeyOf,
  guestUnsuccessfulLookups,
  limitUnsuccessfulLookups,
  limitAttempts,
  passwordChangeAttempts,
  promotionAttempts,
  signInAttempts,
  signUpAttempts,
} from "../attempt-limits"
import middlewares from "../middlewares"
import { createRateLimiter } from "../store/newsletter-subscriptions/rate-limit"

const call = async (mw: (...a: never[]) => unknown, req: Record<string, unknown>) => {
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
  await (mw as (req: unknown, res: unknown, next: unknown) => unknown)(req, res, next)
  return { res, next }
}

/**
 * THE ATTEMPT LIMITS (audit P1/8). What must fail: an eleventh sign-in try for
 * one address getting through; the limit shared across addresses (one address
 * locking out another); the address case or spaces giving a fresh allowance;
 * a refused caller using up the overall cap; a request with no address
 * blocked instead of left to the route's validation; the cart limit counted
 * across carts; one of the routes left unguarded.
 */
describe("the sign-in limit", () => {
  const body = (email: string) => ({ body: { email, password: "x" } })

  it("allows ten tries per address and refuses the eleventh with 429", async () => {
    const mw = limitAttempts({
      perKey: createRateLimiter(ATTEMPT_LIMITS.signInPerAddress),
      keyOf: (req) => addressKeyOf(req.body),
    })
    for (let i = 0; i < ATTEMPT_LIMITS.signInPerAddress.max; i++) {
      expect((await call(mw, body("a@b.hu"))).next).toHaveBeenCalledTimes(1)
    }
    const refused = await call(mw, body("a@b.hu"))
    expect(refused.res.statusCode).toBe(429)
    expect(refused.res.sent).toEqual(TOO_MANY_ATTEMPTS)
    expect(refused.next).not.toHaveBeenCalled()
  })

  it("counts per address: another address is not affected", async () => {
    const mw = limitAttempts({
      perKey: createRateLimiter({ max: 2, windowMs: 60_000 }),
      keyOf: (req) => addressKeyOf(req.body),
    })
    await call(mw, body("a@b.hu"))
    await call(mw, body("a@b.hu"))
    expect((await call(mw, body("a@b.hu"))).res.statusCode).toBe(429)
    expect((await call(mw, body("c@d.hu"))).next).toHaveBeenCalledTimes(1)
  })

  it("the address is trimmed and lower-cased, so case and spaces are not a fresh allowance", async () => {
    expect(addressKeyOf({ email: "  A@B.hu " })).toBe("a@b.hu")
    const mw = limitAttempts({
      perKey: createRateLimiter({ max: 1, windowMs: 60_000 }),
      keyOf: (req) => addressKeyOf(req.body),
    })
    await call(mw, body("a@b.hu"))
    expect((await call(mw, body(" A@B.HU"))).res.statusCode).toBe(429)
  })

  it("no address, or an absurdly long one, is left to the route's own validation", async () => {
    for (const request of [{ body: {} }, { body: undefined }, { body: { email: 5 } }, { body: { email: "x".repeat(300) } }]) {
      expect(addressKeyOf((request as { body: unknown }).body)).toBeNull()
      const { next } = await call(signInAttempts, request)
      expect(next).toHaveBeenCalledTimes(1)
    }
  })

  it("the all-addresses ceiling NEVER refuses: past it, another address still gets through and one warning line is written", async () => {
    const warn = jest.fn()
    const scope = { resolve: () => ({ warn }) }
    const perKey = createRateLimiter({ max: 5, windowMs: 60_000 })
    const mw = limitAttempts({
      perKey,
      overallWarn: { limiter: createRateLimiter({ max: 2, windowMs: 60_000 }), what: "proba-plafon" },
      keyOf: (req) => addressKeyOf(req.body),
    })
    const withScope = (email: string) => ({ ...body(email), scope })
    await call(mw, withScope("a@b.hu"))
    await call(mw, withScope("c@d.hu"))
    // the ceiling is crossed from the third try on: each one goes through
    for (const email of ["e@f.hu", "g@h.hu", "i@j.hu", "k@l.hu"]) {
      const { res, next } = await call(mw, withScope(email))
      expect(res.statusCode).toBe(0)
      expect(next).toHaveBeenCalledTimes(1)
    }
    // one warning for the window, not one per try
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]![0])).toContain("proba-plafon")
  })

  it("the per-address limit still holds above the ceiling", async () => {
    const mw = limitAttempts({
      perKey: createRateLimiter({ max: 1, windowMs: 60_000 }),
      overallWarn: { limiter: createRateLimiter({ max: 1, windowMs: 60_000 }), what: "x" },
      keyOf: (req) => addressKeyOf(req.body),
    })
    const scope = { resolve: () => ({ warn: jest.fn() }) }
    await call(mw, { ...body("a@b.hu"), scope })
    expect((await call(mw, { ...body("a@b.hu"), scope })).res.statusCode).toBe(429)
  })

  it("a missing logger does not stop the try", async () => {
    const mw = limitAttempts({
      perKey: createRateLimiter({ max: 5, windowMs: 60_000 }),
      overallWarn: { limiter: createRateLimiter({ max: 1, windowMs: 60_000 }), what: "nincs-naplo" },
      keyOf: (req) => addressKeyOf(req.body),
    })
    const scope = {
      resolve: () => {
        throw new Error("no logger")
      },
    }
    await call(mw, { ...body("a@b.hu"), scope })
    expect((await call(mw, { ...body("c@d.hu"), scope })).next).toHaveBeenCalledTimes(1)
  })
})

describe("the other limits", () => {
  const code = (cart: string | undefined, over: object = {}) => ({
    params: cart ? { id: cart } : {},
    body: { promo_codes: ["KOD"] },
    headers: {},
    ...over,
  })
  const visitor = (key: string, address = "10.0.0.1") => ({ headers: { "x-acropora-visitor": key, "x-real-ip": address } })

  /** One request through the limit; when it passes, the route answers `answer`. */
  const tries = async (request: object, answer: number | null = 400) => {
    let finish = () => {}
    const res = {
      statusCode: 200,
      once: (_event: string, handler: () => void) => {
        finish = handler
      },
      status(status: number) {
        this.statusCode = status
        return this
      },
      json: () => {},
    }
    const next = jest.fn()
    await promotionAttempts(request as never, res as never, next)
    if (!next.mock.calls.length) return res.statusCode
    if (answer !== null) {
      res.statusCode = answer
      finish()
      await new Promise((done) => setImmediate(done))
    }
    return answer
  }

  it("a refused discount code is counted per cart, ten in ten minutes", async () => {
    for (let i = 0; i < ATTEMPT_LIMITS.promotionsPerCart.max; i++) expect(await tries(code("cart_limit"))).toBe(400)
    expect(await tries(code("cart_limit"))).toBe(429)
    expect(await tries(code("cart_masik"))).toBe(400)
  })

  it("an accepted code does not stay counted, however often it is sent", async () => {
    const who = visitor("9".repeat(32))
    for (let i = 0; i < 60; i++) expect(await tries(code("cart_accepted", who), 200)).toBe(200)
    expect(await tries(code("cart_accepted", who))).toBe(400)
  })

  it("a try is taken before the route answers, so tries sent at once cannot all pass", async () => {
    for (let i = 0; i < ATTEMPT_LIMITS.promotionsPerCart.max; i++) expect(await tries(code("cart_pending"), null)).toBe(null)
    expect(await tries(code("cart_pending"), null)).toBe(429)
  })

  it("a caller is counted over all their carts, and when a cart is created with a code", async () => {
    const who = visitor("a".repeat(32))
    for (let i = 0; i < ATTEMPT_LIMITS.promotionsPerCaller.max; i++) {
      expect(await tries(code(i % 2 ? `cart_new_${i}` : undefined, who))).toBe(400)
    }
    expect(await tries(code(undefined, who))).toBe(429)
    expect(await tries(code("cart_fresh", who))).toBe(429)
    // the refusal by the caller's limit left the cart's own room untouched
    for (let i = 0; i < ATTEMPT_LIMITS.promotionsPerCart.max; i++) {
      expect(await tries(code("cart_fresh", visitor("b".repeat(32))))).toBe(400)
    }
  })

  it("without a visitor key the guests of one address share no caller limit", async () => {
    const bare = { headers: { "x-real-ip": "10.7.7.7" } }
    for (let i = 0; i <= ATTEMPT_LIMITS.promotionsPerCaller.max; i++) {
      expect(await tries(code(`cart_bare_${i}`, bare))).toBe(400)
    }
  })

  it("tries are also counted per source address", async () => {
    const from = (i: number) => visitor(i.toString(16).padStart(32, "c"), "10.9.9.9")
    for (let i = 0; i < ATTEMPT_LIMITS.promotionsPerSource.max; i++) {
      expect(await tries(code(undefined, from(i)))).toBe(400)
    }
    expect(await tries(code(undefined, from(9999)))).toBe(429)
  })

  it("a request without a code is not a try, and one handed over twice is one", async () => {
    const who = visitor("d".repeat(32))
    for (let i = 0; i < 30; i++) {
      expect(await tries({ ...code("cart_empty", who), body: { promo_codes: [] } })).toBe(400)
      expect(await tries({ ...code("cart_empty", who), body: { email: "a@b.hu" } })).toBe(400)
    }
    for (let i = 0; i < ATTEMPT_LIMITS.promotionsPerCart.max; i++) {
      const request = code("cart_twice", who)
      await tries(request)
      expect(await tries(request)).toBe(400)
    }
  })

  it("the password change is counted per account, five in fifteen minutes", async () => {
    for (let i = 0; i < ATTEMPT_LIMITS.passwordChangePerAccount.max; i++) {
      expect(await passwordChangeAttempts.allow("authid_limit")).toBe(true)
    }
    expect(await passwordChangeAttempts.allow("authid_limit")).toBe(false)
    expect(await passwordChangeAttempts.allow("authid_masik")).toBe(true)
  })
})

describe("the admin sign-in limit (card 4e13af79)", () => {
  const body = (email: string) => ({ body: { email, password: "x" } })

  it("allows five tries per address and refuses the sixth with 429, the route does not run", async () => {
    for (let i = 0; i < ATTEMPT_LIMITS.adminSignInPerAddress.max; i++) {
      expect((await call(adminSignInAttempts, body("admin-a@acropora.hu"))).next).toHaveBeenCalledTimes(1)
    }
    const refused = await call(adminSignInAttempts, body("Admin-A@acropora.hu "))
    expect(refused.res.statusCode).toBe(429)
    expect(refused.res.sent).toEqual(TOO_MANY_ATTEMPTS)
    expect(refused.next).not.toHaveBeenCalled()
  })

  it("is counted per address and apart from the customer sign-in, in both directions", async () => {
    // ten customer tries use up the customer allowance for the address, and none of the admin one
    for (let i = 0; i < ATTEMPT_LIMITS.signInPerAddress.max; i++) await call(signInAttempts, body("admin-b@acropora.hu"))
    expect((await call(signInAttempts, body("admin-b@acropora.hu"))).res.statusCode).toBe(429)
    expect((await call(adminSignInAttempts, body("admin-b@acropora.hu"))).next).toHaveBeenCalledTimes(1)
    // and five admin tries for another address leave the customer allowance of that address whole
    for (let i = 0; i < ATTEMPT_LIMITS.adminSignInPerAddress.max; i++) await call(adminSignInAttempts, body("admin-c@acropora.hu"))
    expect((await call(adminSignInAttempts, body("admin-c@acropora.hu"))).res.statusCode).toBe(429)
    expect((await call(signInAttempts, body("admin-c@acropora.hu"))).next).toHaveBeenCalledTimes(1)
    expect((await call(adminSignInAttempts, body("admin-d@acropora.hu"))).next).toHaveBeenCalledTimes(1)
  })

  it("is stricter than the customer's", () => {
    expect(ATTEMPT_LIMITS.adminSignInPerAddress.max).toBeLessThan(ATTEMPT_LIMITS.signInPerAddress.max)
  })
})

describe("the admin reset request limit (card 4e13af79)", () => {
  const body = (identifier: string) => ({ body: { identifier } })

  it("allows three requests per address and refuses the fourth with 429, keyed by the identifier", async () => {
    for (let i = 0; i < ATTEMPT_LIMITS.adminResetPerAddress.max; i++) {
      expect((await call(adminResetAttempts, body("reset-a@acropora.hu"))).next).toHaveBeenCalledTimes(1)
    }
    const refused = await call(adminResetAttempts, body(" Reset-A@acropora.hu"))
    expect(refused.res.statusCode).toBe(429)
    expect(refused.res.sent).toEqual(TOO_MANY_ATTEMPTS)
    expect(refused.next).not.toHaveBeenCalled()
    expect((await call(adminResetAttempts, body("reset-b@acropora.hu"))).next).toHaveBeenCalledTimes(1)
  })

  it("a body with no identifier is left to the route's own validation", async () => {
    for (const request of [{ body: {} }, { body: { identifier: 42 } }, { body: { email: "x@y.hu" } }]) {
      expect((await call(adminResetAttempts, request)).next).toHaveBeenCalledTimes(1)
    }
  })
})

// The limits under `/auth` are wired to parameterised paths, and tested through Medusa's own router: password-doors.unit.spec.ts.
describe("the wiring", () => {
  it.each([
    ["/store/carts", promotionAttempts],
    ["/store/carts/:id", promotionAttempts],
    ["/store/carts/:id/promotions", promotionAttempts],
  ] as const)("guards POST %s", async (matcher, guard) => {
    const guards = (middlewares.routes ?? [])
      .filter((r) => r.matcher === matcher && ((r as { methods?: string[] }).methods ?? []).includes("POST"))
      .flatMap((r) => r.middlewares ?? [])
    expect(guards).toContain(guard)
  })
})

/**
 * THE GUEST LIMITS' WINDOWS. The storefront's "too many attempts" text says "try again later", because two lengths stand
 * behind it: the call limits of fifteen minutes and the daily count of unsuccessful lookups. What must fail: a window
 * changed without anybody looking at that text.
 */
describe("the guest limits' windows", () => {
  it("every guest call limit is counted in fifteen minutes, the unsuccessful lookups in a day", () => {
    const guest = Object.entries(ATTEMPT_LIMITS).filter(([name]) => name.startsWith("guest"))
    expect(guest.length).toBeGreaterThanOrEqual(9)
    for (const [name, rule] of guest)
      expect([name, rule.windowMs]).toEqual([name, name === "guestUnsuccessfulPerAddress" ? 24 * 60 * 60 * 1000 : 15 * 60 * 1000])
  })
})

/**
 * UNSUCCESSFUL LOOKUPS. What must fail: an eleventh unsuccessful call of an address getting through; a successful call
 * using up or resetting the count; another address affected; the refusal differing by what did not match; the log line
 * carrying the address; one of the five guest routes left without the count.
 */
describe("the daily count of unsuccessful lookups", () => {
  const warn = jest.fn()
  const answer = async (mw: (...a: never[]) => unknown, email: string, status: number) => {
    let finish = () => {}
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
      once(_event: string, done: () => void) {
        finish = done
      },
    }
    const next = jest.fn(() => {
      res.statusCode = status
    })
    const req = { body: { email }, scope: { resolve: () => ({ warn }) } }
    await (mw as (req: unknown, res: unknown, next: unknown) => unknown)(req, res, next)
    finish()
    await Promise.resolve()
    return { res, passed: next.mock.calls.length === 1 }
  }
  const limit = () => limitUnsuccessfulLookups(createRateLimiter(ATTEMPT_LIMITS.guestUnsuccessfulPerAddress))

  beforeEach(() => warn.mockClear())

  it("closes the address after ten unsuccessful calls, with one log line that names no address", async () => {
    const mw = limit()
    for (let i = 0; i < 10; i++) expect((await answer(mw, "a@b.hu", 404)).passed).toBe(true)

    const refused = await answer(mw, " A@B.hu ", 200)
    expect(refused.passed).toBe(false)
    expect(refused.res.statusCode).toBe(429)
    expect(refused.res.sent).toEqual(GUEST_ROUTES_CLOSED)
    expect(GUEST_ROUTES_CLOSED.message).toContain("webshop@acropora.hu")
    expect(GUEST_ROUTES_CLOSED.message).toContain("by phone")
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).not.toContain("a@b.hu")
    expect((await answer(mw, "other@b.hu", 404)).passed).toBe(true)
  })

  it("does not count a successful or refused-for-another-reason call, and none of them resets the count", async () => {
    const mw = limit()
    for (let i = 0; i < 9; i++) await answer(mw, "a@b.hu", 404)
    for (const status of [200, 201, 400, 409, 410, 429, 503]) expect((await answer(mw, "a@b.hu", status)).passed).toBe(true)
    expect((await answer(mw, "a@b.hu", 404)).passed).toBe(true)
    expect((await answer(mw, "a@b.hu", 200)).passed).toBe(false)
  })

  it("opens again when the oldest unsuccessful call is a day old", async () => {
    jest.useFakeTimers({ now: new Date("2027-01-02T10:00:00Z") })
    try {
      const mw = limit()
      for (let i = 0; i < 10; i++) await answer(mw, "a@b.hu", 404)
      jest.setSystemTime(new Date("2027-01-03T09:59:00Z"))
      expect((await answer(mw, "a@b.hu", 200)).passed).toBe(false)
      jest.setSystemTime(new Date("2027-01-03T10:00:01Z"))
      expect((await answer(mw, "a@b.hu", 200)).passed).toBe(true)
    } finally {
      jest.useRealTimers()
    }
  })

  it.each([
    "/store/guest-orders/lookup",
    "/store/guest-orders/invoice",
    "/store/guest-orders/problem",
    "/store/guest-orders/problem-photos",
    "/store/guest-orders/withdrawal",
  ])("counts on POST %s", (matcher) => {
    const guards = (middlewares.routes ?? [])
      .filter((r) => r.matcher === matcher)
      .flatMap((r) => r.middlewares ?? [])
    expect(guards).toContain(guestUnsuccessfulLookups)
  })

  it("does not count on the signed-in customer's own withdrawal route", () => {
    const guards = (middlewares.routes ?? [])
      .filter((r) => r.matcher === "/store/customers/me/orders/:order_id/withdrawal")
      .flatMap((r) => r.middlewares ?? [])
    expect(guards).not.toContain(guestUnsuccessfulLookups)
  })
})


describe("the customer's reset request limit (card 7bfca4eb)", () => {
  const body = (identifier: string) => ({ body: { identifier } })

  it("allows three requests per address and refuses the fourth with 429, keyed by the identifier, the same for any address", async () => {
    for (let i = 0; i < ATTEMPT_LIMITS.customerResetPerAddress.max; i++) {
      expect((await call(customerResetAttempts, body("elfelejtett-a@example.hu"))).next).toHaveBeenCalledTimes(1)
    }
    const refused = await call(customerResetAttempts, body(" Elfelejtett-A@example.hu"))
    expect(refused.res.statusCode).toBe(429)
    expect(refused.res.sent).toEqual(TOO_MANY_ATTEMPTS)
    expect(refused.next).not.toHaveBeenCalled()
    expect((await call(customerResetAttempts, body("elfelejtett-b@example.hu"))).next).toHaveBeenCalledTimes(1)
  })

  it("the number is three in fifteen minutes (the same as the admin's), pinned: each request can mail a link to one inbox", () => {
    expect(ATTEMPT_LIMITS.customerResetPerAddress).toEqual({ max: 3, windowMs: 15 * 60 * 1000 })
    expect(ATTEMPT_LIMITS.customerResetPerAddress).toEqual(ATTEMPT_LIMITS.adminResetPerAddress)
  })

  it("is counted apart from the admin's reset and from the sign-in: one does not use up the other", async () => {
    for (let i = 0; i < ATTEMPT_LIMITS.customerResetPerAddress.max; i++) await call(customerResetAttempts, body("megosztott@example.hu"))
    expect((await call(adminResetAttempts, body("megosztott@example.hu"))).next).toHaveBeenCalledTimes(1)
    expect((await call(signInAttempts, { body: { email: "megosztott@example.hu" } })).next).toHaveBeenCalledTimes(1)
  })

  it("a body with no identifier is left to the route's own validation", async () => {
    for (const request of [{ body: {} }, { body: { identifier: 42 } }, { body: { email: "x@y.hu" } }]) {
      expect((await call(customerResetAttempts, request)).next).toHaveBeenCalledTimes(1)
    }
  })
})
