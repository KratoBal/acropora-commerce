import { INTENT_CAP, SESSION_CAP, unmatchedPayments } from "../unmatched"

/**
 * WHAT TURNS RED: money held or taken with no order that is not reported; a payment that has an order, or an abandoned checkout, that
 * is; an intent Stripe did not answer for that passes as "none"; a cap reached without `truncated`; a customer's datum in the answer.
 */
const NOW = Date.parse("2026-12-23T12:00:00.000Z")
const session = (data: unknown, created_at = "2026-12-23T10:00:00.000Z") => ({ provider_id: "pp_stripe_stripe", data, created_at })
const order = (id: string, intent: string) => ({
  id,
  display_id: 1,
  total: 10,
  currency_code: "huf",
  payment_collections: [{ payments: [{ provider_id: "pp_stripe_stripe", data: { id: intent } }] }],
})
const intent = (status: string, more: Record<string, unknown> = {}) => ({
  status: 200,
  body: { status, currency: "huf", amount: 470000, amount_received: status === "succeeded" ? 470000 : 0, amount_capturable: status === "requires_capture" ? 470000 : 0, receipt_email: "vevo@example.com", shipping: { name: "Vevő" }, ...more },
})

const run = async (sessions: unknown[], orders: unknown[], answers: Record<string, unknown>) => {
  const listed: any[] = []
  const asked: string[] = []
  const graphs: any[] = []
  const result = await unmatchedPayments(
    {
      read: async (path) => {
        asked.push(path)
        const answer = answers[path.replace("payment_intents/", "")]
        if (answer instanceof Error) throw answer
        return (answer ?? { status: 404, body: null }) as never
      },
      payments: {
        listPaymentSessions: async (...args) => {
          listed.push(args)
          return sessions
        },
      },
      query: {
        graph: async (input) => {
          graphs.push(input)
          return { data: graphs.length === 1 ? orders : [] }
        },
      },
    },
    { hours: 24, graceMinutes: 30, now: NOW },
  )
  return { result, listed, asked, graphs }
}

describe("unmatchedPayments", () => {
  it("reports a held and a taken payment no order carries, with the amount, and nothing of the customer", async () => {
    const { result } = await run([session({ id: "pi_held" }), session({ id: "pi_taken" }, "2026-12-23T09:00:00.000Z")], [], {
      pi_held: intent("requires_capture"),
      pi_taken: intent("succeeded", { amount_received: 100000 }),
    })
    expect(result).toEqual({
      hours: 24,
      grace_minutes: 30,
      intents: 2,
      without_order: 2,
      unmatched: [
        { payment_intent: "pi_held", status: "requires_capture", session_created_at: "2026-12-23T10:00:00.000Z", currency: "huf", amount_minor: 470000, amount: 4700 },
        { payment_intent: "pi_taken", status: "succeeded", session_created_at: "2026-12-23T09:00:00.000Z", currency: "huf", amount_minor: 100000, amount: 1000 },
      ],
      unread: 0,
      truncated: false,
    })
  })

  it("a payment with an order is not reported, and Stripe is not asked about it", async () => {
    const { result, asked } = await run([session({ id: "pi_A" }), session({ id: "pi_B" })], [order("order_1", "pi_A")], { pi_A: intent("succeeded"), pi_B: intent("succeeded") })
    expect(asked).toEqual(["payment_intents/pi_B"])
    expect(result.unmatched.map((p) => p.payment_intent)).toEqual(["pi_B"])
    expect(result).toMatchObject({ intents: 2, without_order: 1 })
  })

  it.each(["requires_payment_method", "requires_action", "requires_confirmation", "canceled", "processing"])("an intent at %s is no money taken", async (status) => {
    const { result } = await run([session({ id: "pi_A" })], [], { pi_A: intent(status) })
    expect(result).toMatchObject({ unmatched: [], unread: 0, without_order: 1 })
  })

  it("a mixed cart's shared payment is one intent, asked and reported once, dated by its first session", async () => {
    const share = { stripe_share: { transactionId: "pi_M", total: 9000, own: 5000 } }
    const { result, asked } = await run(
      [session({ stripe_share: { ...share.stripe_share, own: 4000, joined: true } }), session(share, "2026-12-23T08:00:00.000Z")],
      [],
      { pi_M: intent("requires_capture") },
    )
    expect(asked).toEqual(["payment_intents/pi_M"])
    expect(result.unmatched).toHaveLength(1)
    expect(result.unmatched[0].session_created_at).toBe("2026-12-23T08:00:00.000Z")
  })

  it.each([
    ["an error", new Error("stripe could not be reached")],
    ["a refusal", { status: 403, body: { error: { type: "invalid_request_error" } } }],
    ["an answer without a status", { status: 200, body: {} }],
  ])("%s from Stripe is counted as unread, not as none", async (_name, answer) => {
    const { result } = await run([session({ id: "pi_A" }), session({ id: "pi_B" })], [], { pi_A: answer, pi_B: intent("canceled") })
    expect(result).toMatchObject({ unmatched: [], unread: 1 })
  })

  it("asks for the window's Stripe sessions only, and leaves out the ones still inside the grace", async () => {
    const { listed, graphs } = await run([session({ id: "pi_A" })], [], { pi_A: intent("canceled") })
    expect(listed[0][0]).toEqual({
      provider_id: "pp_stripe_stripe",
      created_at: { $gte: "2026-12-22T12:00:00.000Z", $lte: "2026-12-23T11:30:00.000Z" },
    })
    expect(listed[0][1]).toMatchObject({ take: SESSION_CAP, order: { created_at: "DESC" } })
    // an order can come long after its session: the orders have no upper end
    expect(graphs[0].filters.created_at.$lte).toBeUndefined()
  })

  it("a cap reached is said: too many sessions, too many intents", async () => {
    const many = (n: number, id: (i: number) => string) => Array.from({ length: n }, (_, i) => session({ id: id(i) }))
    expect((await run(many(SESSION_CAP, () => "pi_same"), [order("order_1", "pi_same")], {})).result.truncated).toBe(true)
    const over = await run(many(INTENT_CAP + 1, (i) => `pi_${i}`), [], Object.fromEntries(Array.from({ length: INTENT_CAP + 1 }, (_, i) => [`pi_${i}`, intent("canceled")])))
    expect(over.asked).toHaveLength(INTENT_CAP)
    expect(over.result).toMatchObject({ truncated: true, without_order: INTENT_CAP + 1, unread: 0 })
    expect((await run(many(INTENT_CAP, (i) => `pi_${i}`), [], Object.fromEntries(Array.from({ length: INTENT_CAP }, (_, i) => [`pi_${i}`, intent("canceled")])))).result.truncated).toBe(false)
  })

  it("no card session in the window: nothing is asked, and the answer is a real none", async () => {
    const { result, asked } = await run([], [], {})
    expect(asked).toEqual([])
    expect(result).toMatchObject({ intents: 0, without_order: 0, unmatched: [], unread: 0, truncated: false })
  })
})
