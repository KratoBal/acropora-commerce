import { decodeSetupInput, planPasswordSetup, setupKeyOf, setupRefusal, type SetupAccount, type SetupIdentity } from "../password-setup"

/**
 * WHAT TURNS THIS RED: somebody who has got in being mailed; somebody who never did being left out (a placeholder identity is not
 * getting in); a blocked customer or one mailed earlier getting a mail; an `apply` that runs on another count, without the switch, or
 * while the old passwords still work.
 */
const account = (n: number, metadata: Record<string, unknown> = {}, email = `vevo${n}@example.test`): SetupAccount => ({
  id: `cus_${n}`,
  email,
  first_name: "Anna",
  last_name: "Kiss",
  metadata: { unas_customer_id: String(n), ...metadata },
})
const identity = (over: Partial<SetupIdentity>): SetupIdentity => ({
  provider: "emailpass",
  entity_id: "nobody@example.test",
  customer_id: null,
  placeholder: false,
  ownerless: false,
  ...over,
})
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64")

describe("planPasswordSetup", () => {
  it("mails an imported customer with no way in, named family name first", () => {
    const plan = planPasswordSetup([account(1)], [], new Map())
    expect(plan.eligible).toEqual([{ unas_id: "1", to: "vevo1@example.test", name: "Kiss Anna" }])
    expect(plan.counts).toEqual({ imported: 1, eligible: 1, blocked: 0, has_login: 0, unreachable: 0, already_mailed: 0, uncertain: 0 })
  })

  it("leaves out whoever has got in: a password for the address, any sign-in tied to the account, or the transfer's mark", () => {
    const plan = planPasswordSetup(
      [account(1), account(2), account(3, { unas_password_transferred_at: "2027-01-02T10:00:00.000Z" })],
      [
        identity({ entity_id: "VEVO1@example.test" }),
        identity({ provider: "google", entity_id: "google-sub-2", customer_id: "cus_2" }),
      ],
      new Map()
    )
    expect(plan.counts).toMatchObject({ eligible: 0, has_login: 3 })
  })

  it("a placeholder is not getting in: a reset asked for and never finished is still mailed", () => {
    const plan = planPasswordSetup(
      [account(1)],
      [identity({ entity_id: "vevo1@example.test", customer_id: "cus_1", placeholder: true })],
      new Map()
    )
    expect(plan.counts).toMatchObject({ eligible: 1, has_login: 0 })
  })

  it("an identity nobody signs in with is not getting in", () => {
    const plan = planPasswordSetup([account(1)], [identity({ entity_id: "vevo1@example.test", ownerless: true })], new Map())
    expect(plan.counts).toMatchObject({ eligible: 1, has_login: 0 })
  })

  it("another provider's identity that only shares the address is not a password for it", () => {
    const plan = planPasswordSetup([account(1)], [identity({ provider: "google", entity_id: "vevo1@example.test" })], new Map())
    expect(plan.counts.eligible).toBe(1)
  })

  it("never the blocked, never an account that was not imported", () => {
    const plan = planPasswordSetup(
      [account(1, { unas_blocked: true }), { ...account(2), metadata: {} }, { ...account(3), metadata: null }],
      [],
      new Map()
    )
    expect(plan.eligible).toEqual([])
    expect(plan.counts).toMatchObject({ imported: 1, blocked: 1 })
  })

  it("counts apart the address the forgot-password page would do nothing for", () => {
    const plan = planPasswordSetup(
      [account(1, {}, ""), account(2, {}, "Vevo@example.test"), account(3, {}, "ketto@example.test"), account(4, {}, "ketto@example.test")],
      [],
      new Map()
    )
    expect(plan.eligible).toEqual([])
    expect(plan.counts.unreachable).toBe(4)
  })

  it("never again to whoever got it, and not to one whose send has no sure end", () => {
    const plan = planPasswordSetup(
      [account(1), account(2), account(3), account(4)],
      [],
      new Map([
        [setupKeyOf({ unas_id: "1" }), "sent"],
        [setupKeyOf({ unas_id: "2" }), "sending"],
        [setupKeyOf({ unas_id: "3" }), "uncertain"],
        // the closing mail's row of the same customer is another mail: it must not hold this one back
        ["unas-closing:unas:4", "sent"],
      ])
    )
    expect(plan.counts).toMatchObject({ eligible: 1, already_mailed: 1, uncertain: 2 })
    expect(plan.eligible.map((r) => r.unas_id)).toEqual(["4"])
  })
})

describe("decodeSetupInput", () => {
  it("plans unless told to apply, and apply needs the count", () => {
    expect(decodeSetupInput(b64({}))).toEqual({ mode: "plan" })
    expect(decodeSetupInput(b64({ mode: "apply", confirm_count: 55 }))).toEqual({ mode: "apply", confirm_count: 55 })
    expect(() => decodeSetupInput(b64({ mode: "apply" }))).toThrow("confirm_count")
    expect(() => decodeSetupInput(b64({ mode: "send" }))).toThrow("plan or apply")
    expect(() => decodeSetupInput(null)).toThrow("base64")
    expect(() => decodeSetupInput("not json")).toThrow("valid JSON")
  })
})

describe("setupRefusal", () => {
  const plan = planPasswordSetup([account(1)], [], new Map())
  const apply = (confirm_count: number) => ({ mode: "apply" as const, confirm_count })

  it("lets exactly the planned count through, and nothing else", () => {
    expect(setupRefusal(apply(1), plan, null, false, null)).toBeNull()
    expect(setupRefusal(apply(2), plan, null, false, null)).toContain("eligible 1")
    expect(setupRefusal(apply(1), plan, "switch_off", false, null)).toContain("switch_off")
    expect(setupRefusal(apply(1), plan, null, true, null)).toContain("ACROPORA_UNAS_LAZY_PASSWORD")
    expect(setupRefusal(apply(1), plan, null, false, "switch_off")).toContain("password-reset")
  })
})
