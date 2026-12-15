import { type ClosingCandidate, applyClosing, closingRefusal, decodeClosingInput, planClosing } from "../closing"

/*
  WHAT TURNS THIS RED (V1 K6 slice 3; barracuda 74709 point 3): a closing mail to a customer who already signed in (a real password
  identity), to a blocked one, or twice; the forgotten-password placeholder taken as signed in; the mail going while the lazy transfer
  is on, or with its own switch off, or with a count that is not the plan's; a customer marked as mailed when nothing was sent or
  queued. Everything is made up.
*/
const c = (id: string, metadata: Record<string, unknown> = {}): ClosingCandidate => ({
  id,
  email: `${id}@Example.test`,
  name: null,
  metadata: { unas_customer_id: id, ...metadata },
})
const identities: Record<string, { placeholder: boolean } | null> = {
  "signed@example.test": { placeholder: false },
  "placeholder@example.test": { placeholder: true },
}
const lookup = async (email: string) => identities[email] ?? null

describe("the closing mail's plan", () => {
  it("only the imported customers who never signed in, not blocked, not yet mailed; a placeholder is not a sign-in", async () => {
    const plan = await planClosing(
      [c("never"), c("placeholder"), c("signed"), c("blocked", { unas_blocked: true }), c("mailed", { unas_closing_mail_at: "2027-01-01T00:00:00Z" })],
      lookup
    )
    expect(plan.eligible.map((x) => x.id)).toEqual(["never", "placeholder"])
    expect(plan.counts).toEqual({ imported: 5, eligible: 2, signed_in: 1, blocked: 1, already_mailed: 1 })
  })

  it("a real password under the account's own letter case counts as a sign-in (barracuda on #1098)", async () => {
    const mixed = { ...c("mixed"), email: "Mixed@Example.test" }
    const plan = await planClosing([mixed], async (email) => (email === "Mixed@Example.test" ? { placeholder: false } : null))
    expect(plan.counts).toMatchObject({ eligible: 0, signed_in: 1 })
  })

  it("apply refuses with the lazy transfer on, with the mail switch off, or with another count", async () => {
    const plan = await planClosing([c("never")], lookup)
    const ok = decodeClosingInput(Buffer.from(JSON.stringify({ mode: "apply", closes_at: "2027-02-15", confirm_count: 1 })).toString("base64"))
    if (ok.mode !== "apply") throw new Error("mode")
    expect(closingRefusal(ok, plan, false, true)).toBeNull()
    expect(closingRefusal(ok, plan, true, true)).toContain("lazy transfer off")
    expect(closingRefusal(ok, plan, false, false)).toContain("nothing would be sent")
    expect(closingRefusal({ ...ok, confirm_count: 2 }, plan, false, true)).toContain("does not repeat")
    expect(decodeClosingInput(null)).toEqual({ mode: "plan" })
    for (const bad of [{ mode: "apply", closes_at: "jövő hónap", confirm_count: 1 }, { mode: "apply", closes_at: "2027-02-15" }])
      expect(() => decodeClosingInput(Buffer.from(JSON.stringify(bad)).toString("base64"))).toThrow()
  })

  it("marks a customer as mailed only when the mail was sent or queued", async () => {
    const plan = await planClosing([c("a"), c("b"), c("d")], lookup)
    const marked: string[] = []
    const results = await applyClosing(
      plan,
      "2027-02-15",
      async (x) => (x.id === "a" ? { sent: true } : x.id === "b" ? { sent: false, reason: "queued" } : { sent: false, reason: "failed" }),
      async (x) => {
        marked.push(x.id)
      }
    )
    expect(results).toEqual({ sent: 1, queued: 1, failed: 1 })
    expect(marked).toEqual(["a", "b"])
  })
})
