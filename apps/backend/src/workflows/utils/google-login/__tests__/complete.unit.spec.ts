import { completeGoogleLogin, GoogleLoginError, type GoogleLoginDeps } from "../complete"

type AI = {
  id: string
  app_metadata?: Record<string, unknown>
  user_metadata?: Record<string, unknown>
  provider_identities?: { id: string; provider: string; entity_id: string }[]
}

/** The auth identity the Google callback made: a Google provider identity, Google's claims, no customer. */
const GOOGLE_IDENTITY = (over: Partial<AI> = {}): AI => ({
  id: "authid_google",
  app_metadata: {},
  user_metadata: { email: "Vevo@Example.invalid", given_name: "Géza", family_name: "Kovács" },
  provider_identities: [{ id: "pi_g", provider: "google", entity_id: "google-sub-1" }],
  ...over,
})

const PASSWORD = (over: Partial<AI> = {}): AI => ({
  id: "authid_pw",
  app_metadata: { customer_id: "cus_1" },
  provider_identities: [{ id: "pi_pw", provider: "emailpass", entity_id: "vevo@example.invalid" }],
  ...over,
})

const fixture = (
  o: {
    identity?: AI
    customers?: { id: string; email: string; has_account: boolean; first_name?: string; last_name?: string }[]
    passwords?: AI[]
    verified?: string[]
  } = {}
) => {
  const identity = o.identity ?? GOOGLE_IDENTITY()
  const calls = {
    updated: [] as unknown[],
    deleted: [] as string[][],
    created: [] as unknown[],
    notified: [] as unknown[],
  }
  const deps: GoogleLoginDeps = {
    retrieveAuthIdentity: async () => identity as never,
    updateAuthIdentity: async (d) => void calls.updated.push(d),
    listPasswordIdentities: async (email) =>
      (o.passwords ?? []).map((a) => ({
        id: a.provider_identities![0].id,
        entity_id: email,
        auth_identity: a as never,
      })),
    isVerified: async (id) => (o.verified ?? []).includes(id),
    deleteAuthIdentities: async (ids) => void calls.deleted.push(ids),
    listCustomersByEmail: async () => (o.customers ?? []) as never,
    createCustomerAccount: async (i) => {
      calls.created.push(i)
      return { id: "cus_new" }
    },
    notifyLinked: async (n) => void calls.notified.push(n),
  }
  return { deps, calls }
}

const ACCOUNT = { id: "cus_1", email: "vevo@example.invalid", has_account: true, first_name: "Géza", last_name: "Kovács" }
const GUEST = { id: "cus_guest", email: "vevo@example.invalid", has_account: false }

/**
 * A GOOGLE-BELEPES BEFEJEZESE (card 28d69de0; a szabalyok acrobote, 2026-12-14). MI PIROSIT: ha egy megerositett jelszavas fiok jelszava torlodne; ha egy MEGEROSITETLEN jelszavas azonosito a kotes utan tovabb belephetne (a negativ eset); ha az admin
 * felhasznalo vagy MAS vevo azonositoja torlodne; ha vendeg rekordhoz kotnenk, vagy fiok nelkul az email-belepes mégis fiokot hozna letre az ASZF nelkul; ha nem Google-azonosito tokenje kotest vegezhetne; ha az ertesito elmaradna, vagy rossz allitast
 * (jelszo torolve) hordozna; ha a mar kotott azonosito ujra kotne.
 */
describe("completeGoogleLogin", () => {
  it("ties the identity to the existing ACCOUNT; a VERIFIED password identity stays, the notice says no password was removed", async () => {
    const { deps, calls } = fixture({ customers: [ACCOUNT], passwords: [PASSWORD()], verified: ["authid_pw"] })
    const r = await completeGoogleLogin(deps, { authIdentityId: "authid_google", create: false })
    expect(r).toEqual({ status: "linked", customer_id: "cus_1", password_removed: false })
    expect(calls.updated).toEqual([{ id: "authid_google", app_metadata: { customer_id: "cus_1" } }])
    expect(calls.deleted).toEqual([])
    expect(calls.notified).toEqual([{ customer_id: "cus_1", email: "vevo@example.invalid", name: "Kovács Géza", password_removed: false }])
  })

  it("an UNVERIFIED password identity of that customer is removed in the same step, with the notice saying so (the negative case: its password no longer signs in)", async () => {
    const { deps, calls } = fixture({ customers: [ACCOUNT], passwords: [PASSWORD()], verified: [] })
    const r = await completeGoogleLogin(deps, { authIdentityId: "authid_google", create: false })
    expect(r).toEqual({ status: "linked", customer_id: "cus_1", password_removed: true })
    expect(calls.deleted).toEqual([["authid_pw"]])
    expect(calls.notified).toHaveLength(1)
    expect((calls.notified[0] as { password_removed: boolean }).password_removed).toBe(true)
  })

  it("only the customer's OWN password identity: an admin user's and another customer's identity with the same address stay", async () => {
    const admin = PASSWORD({ id: "authid_admin", app_metadata: { user_id: "user_1" } })
    const mixed = PASSWORD({ id: "authid_both", app_metadata: { customer_id: "cus_1", user_id: "user_1" } })
    const other = PASSWORD({ id: "authid_other", app_metadata: { customer_id: "cus_other" } })
    const loose = PASSWORD({ id: "authid_loose", app_metadata: {} })
    const { deps, calls } = fixture({ customers: [ACCOUNT], passwords: [admin, mixed, other, loose] })
    const r = await completeGoogleLogin(deps, { authIdentityId: "authid_google", create: false })
    expect(r.password_removed).toBe(false)
    expect(calls.deleted).toEqual([])
  })

  it("a guest record is NOT tied: the sign-in page gets no_account, the registration page (create) makes a new account from Google's claims", async () => {
    const a = fixture({ customers: [GUEST] })
    expect(await completeGoogleLogin(a.deps, { authIdentityId: "authid_google", create: false })).toEqual({
      status: "no_account",
      customer_id: null,
      password_removed: false,
    })
    expect(a.calls.updated).toEqual([])
    expect(a.calls.created).toEqual([])
    const b = fixture({ customers: [GUEST] })
    const r = await completeGoogleLogin(b.deps, { authIdentityId: "authid_google", create: true })
    expect(r).toEqual({ status: "created", customer_id: "cus_new", password_removed: false })
    expect(b.calls.created).toEqual([
      { authIdentityId: "authid_google", email: "vevo@example.invalid", first_name: "Géza", last_name: "Kovács" },
    ])
    expect(b.calls.notified).toEqual([])
  })

  it("no customer at all: the same, nothing is made without the caller's create", async () => {
    const { deps, calls } = fixture({ customers: [] })
    expect((await completeGoogleLogin(deps, { authIdentityId: "x", create: false })).status).toBe("no_account")
    expect(calls.created).toEqual([])
  })

  it("an identity already tied to a customer is left alone", async () => {
    const { deps, calls } = fixture({ identity: GOOGLE_IDENTITY({ app_metadata: { customer_id: "cus_1" } }), customers: [ACCOUNT] })
    const r = await completeGoogleLogin(deps, { authIdentityId: "x", create: true })
    expect(r).toEqual({ status: "already", customer_id: "cus_1", password_removed: false })
    expect(calls.updated).toEqual([])
    expect(calls.notified).toEqual([])
  })

  it("a token that is not a Google identity, or a Google identity without an address, finishes nothing", async () => {
    const pw = fixture({ identity: PASSWORD() })
    await expect(completeGoogleLogin(pw.deps, { authIdentityId: "x", create: true })).rejects.toBeInstanceOf(GoogleLoginError)
    const noMail = fixture({ identity: GOOGLE_IDENTITY({ user_metadata: {} }) })
    await expect(completeGoogleLogin(noMail.deps, { authIdentityId: "x", create: true })).rejects.toMatchObject({ code: "no_email" })
    expect(pw.calls.updated.length + noMail.calls.updated.length).toBe(0)
  })
})
