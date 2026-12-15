import type { UnasCustomerRow } from "../../customer-import/unas-customers"
import { applyClosing, closingKeyOf, closingRefusal, decodeClosingInput, planClosing } from "../closing"

/*
  WHAT TURNS THIS RED (V1 K6 slice 3; Balázs 2026-12-15: before the switch, every registered UNAS customer, through Brevo): a closing
  mail to a blocked customer, or twice (a key already recorded); the mail going when it cannot go now, or with a count that is not the
  plan's; a row recorded as mailed when Brevo did not take the mail; a failed record after a sent mail hidden among the sent ones.
  Everything is made up.
*/
const row = (unas_id: string, extra: Partial<UnasCustomerRow> = {}) =>
  ({ unas_id, email: `${unas_id}@example.test`, name: null, blocked: false, ...extra }) as UnasCustomerRow
const recorded = new Set([closingKeyOf({ unas_id: "mailed" })])
const already = async (key: string) => recorded.has(key)
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64")

describe("the closing mail's plan", () => {
  it("every row but the blocked and the already mailed; the key is the UNAS id", async () => {
    const plan = await planClosing([row("1"), row("2"), row("blocked", { blocked: true }), row("mailed")], 3, already)
    expect(plan.eligible.map((x) => x.unas_id)).toEqual(["1", "2"])
    expect(plan.counts).toEqual({ rows: 4, row_problems: 3, eligible: 2, blocked: 1, already_mailed: 1 })
    expect(closingKeyOf({ unas_id: "42" })).toBe("unas-closing:unas:42")
  })

  it("apply refuses when the mail cannot go now or with another count; the input needs the file, the day and the count", async () => {
    const plan = await planClosing([row("1")], 0, already)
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

  it("records a row only when Brevo took its mail, and a failed record after a sent mail is counted apart", async () => {
    const plan = await planClosing([row("a"), row("b"), row("c"), row("d")], 0, already)
    const keys: string[] = []
    const results = await applyClosing(
      plan,
      "2027-02-15",
      async (x) => (x.unas_id === "b" ? { sent: false, reason: "send_failed" } : x.unas_id === "c" ? { sent: false } : { sent: true }),
      async (x, key) => {
        if (x.unas_id === "d") throw new Error("db down")
        keys.push(key)
      }
    )
    expect(results).toEqual({ sent: 1, send_failed: 1, failed: 1, sent_not_recorded: 1 })
    expect(keys).toEqual(["unas-closing:unas:a"])
  })
})
