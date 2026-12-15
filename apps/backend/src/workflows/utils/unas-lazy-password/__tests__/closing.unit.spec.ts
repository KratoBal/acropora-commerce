import type { UnasCustomerRow } from "../../customer-import/unas-customers"
import { type ClosingReservations, applyClosing, closingKeyOf, closingRefusal, decodeClosingInput, planClosing } from "../closing"

/*
  WHAT TURNS THIS RED (V1 K6 slice 3; Balázs 2026-12-15: before the switch, every registered UNAS customer, through Brevo; barracuda 74868:
  reserved before the send). A closing mail to a blocked customer, or twice: a key already sent, a key whose outcome is unknown, or two
  runs at once on one customer; the mail going when it cannot go now, or with a count that is not the plan's; a sure refusal that keeps
  the customer reserved (never retried), an unknown outcome that releases it (sent again); a failed settle hidden among the sent ones.
  Everything is made up.
*/
const row = (unas_id: string, extra: Partial<UnasCustomerRow> = {}) =>
  ({ unas_id, email: `${unas_id}@example.test`, name: null, blocked: false, ...extra }) as UnasCustomerRow
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64")

/** The reservations as the table keeps them: one statement each, the key unique (an in-memory twin of `unas-closing-send.ts`). */
const store = (initial: Record<string, string> = {}) => {
  const states = new Map(Object.entries(initial))
  const reservations: ClosingReservations = {
    reserve: async (key) => {
      if (states.has(key)) return false
      states.set(key, "sending")
      return true
    },
    settle: async (key, outcome) => {
      if (states.get(key) !== "sending") return false
      if (outcome === "released") states.delete(key)
      else states.set(key, outcome)
      return true
    },
  }
  return { states, reservations }
}

describe("the closing mail's plan", () => {
  it("every row but the blocked, the sent and the unknown; a run's leftover reservation counts as unknown; the key is the UNAS id", () => {
    const { states } = store({
      [closingKeyOf({ unas_id: "sent" })]: "sent",
      [closingKeyOf({ unas_id: "uncertain" })]: "uncertain",
      [closingKeyOf({ unas_id: "left" })]: "sending",
    })
    const plan = planClosing([row("1"), row("2"), row("blocked", { blocked: true }), row("sent"), row("uncertain"), row("left")], 3, states)
    expect(plan.eligible.map((x) => x.unas_id)).toEqual(["1", "2"])
    expect(plan.counts).toEqual({ rows: 6, row_problems: 3, eligible: 2, blocked: 1, already_mailed: 1, uncertain: 2 })
    expect(closingKeyOf({ unas_id: "42" })).toBe("unas-closing:unas:42")
  })

  it("apply refuses when the mail cannot go now or with another count; the input needs the file, the day and the count", () => {
    const plan = planClosing([row("1")], 0, new Map())
    const ok = decodeClosingInput(b64({ mode: "apply", file: "/x.json", closes_at: "2027-02-15", confirm_count: 1 }))
    if (ok.mode !== "apply") throw new Error("mode")
    expect(closingRefusal(ok, plan, null)).toBeNull()
    expect(closingRefusal(ok, plan, "brevo_off")).toContain("nothing is sent")
    expect(closingRefusal({ ...ok, confirm_count: 2 }, plan, null)).toContain("does not repeat")
    expect(decodeClosingInput(b64({ file: "/x.json" }))).toEqual({ mode: "plan", file: "/x.json" })
    for (const bad of [
      null,
      b64({ mode: "plan" }),
      b64({ mode: "apply", file: "/x.json", closes_at: "jövő hónap", confirm_count: 1 }),
      b64({ mode: "apply", file: "/x.json", closes_at: "2027-02-15" }),
    ])
      expect(() => decodeClosingInput(bad)).toThrow()
  })
})

describe("the closing mail's apply: reserved before the send", () => {
  it("sent becomes sent; a sure refusal releases the customer; an unknown outcome stays and the next plan counts it, never sends it", async () => {
    const { states, reservations } = store()
    const rows = [row("ok"), row("refused"), row("unknown")]
    const send = jest.fn(async (x: UnasCustomerRow) =>
      x.unas_id === "ok" ? { sent: true } : x.unas_id === "refused" ? { sent: false, reason: "send_failed" } : { sent: false, reason: "send_uncertain" }
    )
    expect(await applyClosing(planClosing(rows, 0, states), "2027-02-15", send, reservations)).toEqual({
      sent: 1,
      send_failed: 1,
      send_uncertain: 1,
    })
    expect(Object.fromEntries(states)).toEqual({ "unas-closing:unas:ok": "sent", "unas-closing:unas:unknown": "uncertain" })
    // the second run: only the refused one goes again; the unknown is counted, not sent
    send.mockClear()
    const again = planClosing(rows, 0, states)
    expect(again.counts).toMatchObject({ eligible: 1, already_mailed: 1, uncertain: 1 })
    await applyClosing(again, "2027-02-15", send, reservations)
    expect(send.mock.calls.map(([x]) => x.unas_id)).toEqual(["refused"])
  })

  it("two runs at once on the same customers: each customer gets one send", async () => {
    const { reservations } = store()
    const rows = [row("a"), row("b"), row("c")]
    const sends: string[] = []
    const send = async (x: UnasCustomerRow) => {
      sends.push(x.unas_id)
      await new Promise((resolve) => setTimeout(resolve, 5))
      return { sent: true }
    }
    // both planned before either sent: the plan alone cannot stop the second run, the reservation must
    const [first, second] = [planClosing(rows, 0, new Map()), planClosing(rows, 0, new Map())]
    const results = await Promise.all([
      applyClosing(first, "2027-02-15", send, reservations),
      applyClosing(second, "2027-02-15", send, reservations),
    ])
    expect(sends.sort()).toEqual(["a", "b", "c"])
    expect((results[0].sent ?? 0) + (results[1].sent ?? 0)).toBe(3)
    expect((results[0].held_by_another_run ?? 0) + (results[1].held_by_another_run ?? 0)).toBe(3)
  })

  it("a settle that fails is said, and the customer stays reserved (never sent again)", async () => {
    const { states, reservations } = store()
    const failing: ClosingReservations = {
      reserve: reservations.reserve,
      settle: async () => {
        throw new Error("db down")
      },
    }
    const results = await applyClosing(
      planClosing([row("a"), row("b")], 0, states),
      "2027-02-15",
      async (x) => (x.unas_id === "a" ? { sent: true } : { sent: false, reason: "send_failed" }),
      failing
    )
    expect(results).toEqual({ sent_not_recorded: 1, not_released: 1 })
    expect(planClosing([row("a"), row("b")], 0, states).counts).toMatchObject({ eligible: 0, uncertain: 2 })
  })
})
