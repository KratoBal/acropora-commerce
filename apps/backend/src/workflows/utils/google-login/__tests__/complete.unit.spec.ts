import {
  completeGoogleLogin,
  confirmGoogleLink,
  GoogleLoginError,
  isGoogleAuthority,
  type GoogleLoginDeps,
} from "../complete"

type AI = {
  id: string
  app_metadata?: Record<string, unknown>
  provider_identities?: { id: string; provider: string; entity_id: string; user_metadata?: Record<string, unknown> }[]
}

/**
 * The auth identity the Google callback made, IN THE SHAPE MEDUSA MAKES IT (2026-12-16: the earlier fixture put Google's claims on the auth identity, the shape the code expected,
 * and the real sign-in refused with `no_email`): a Google provider identity that carries the claims as ITS `user_metadata`, an auth identity with `app_metadata` only, no customer.
 * `user_metadata` in `over` is the provider identity's.
 */
const GOOGLE_IDENTITY = (over: Partial<AI> & { user_metadata?: Record<string, unknown> } = {}): AI => {
  const { user_metadata, ...rest } = over
  return {
    id: "authid_google",
    app_metadata: {},
    provider_identities: [
      {
        id: "pi_g",
        provider: "google",
        entity_id: "google-sub-1",
        user_metadata: user_metadata ?? { email: "Vevo@Gmail.com", given_name: "Géza", family_name: "Kovács" },
      },
    ],
    ...rest,
  }
}

const PASSWORD = (over: Partial<AI> = {}): AI => ({
  id: "authid_pw",
  app_metadata: { customer_id: "cus_1" },
  provider_identities: [{ id: "pi_pw", provider: "emailpass", entity_id: "vevo@gmail.com" }],
  ...over,
})

const fixture = (
  o: {
    identity?: AI
    customers?: { id: string; email: string; has_account: boolean; first_name?: string; last_name?: string; metadata?: Record<string, unknown> }[]
    passwords?: AI[]
    /** the owner has confirmed the account's address */
    confirmed?: boolean
    mailGoes?: boolean
  } = {}
) => {
  const identity = o.identity ?? GOOGLE_IDENTITY()
  const calls = {
    updated: [] as unknown[],
    deleted: [] as string[][],
    accounts: [] as string[],
    created: [] as unknown[],
    notified: [] as unknown[],
    confirmations: [] as unknown[],
    addresses: [] as unknown[],
    /** the order of the writes */
    order: [] as string[],
  }
  const deps: GoogleLoginDeps = {
    retrieveAuthIdentity: async () => identity as never,
    updateAuthIdentity: async (d) => {
      calls.order.push("tie")
      calls.updated.push(d)
    },
    // like the database: whatever is tied to the customer, under any spelling of the address
    listPasswordIdentitiesOf: async (customerId) => (o.passwords ?? []).filter((a) => a.app_metadata?.customer_id === customerId),
    isAddressConfirmed: async () => {
      calls.order.push("confirmed?")
      return o.confirmed === true
    },
    confirmAddress: async (id, options) => {
      calls.order.push("confirm")
      calls.addresses.push({ id, ...options })
    },
    deleteAuthIdentities: async (ids) => {
      calls.order.push("remove")
      calls.deleted.push(ids)
    },
    listCustomersByEmail: async () => (o.customers ?? []) as never,
    markHasAccount: async (id) => void calls.accounts.push(id),
    createCustomerAccount: async (i) => {
      calls.created.push(i)
      return { id: "cus_new" }
    },
    sendLinkConfirmation: async (i) => {
      calls.confirmations.push(i)
      return o.mailGoes !== false
    },
    notifyLinked: async (n) => void calls.notified.push(n),
  }
  return { deps, calls }
}

const ACCOUNT = { id: "cus_1", email: "vevo@gmail.com", has_account: true, first_name: "Géza", last_name: "Kovács" }
const GUEST = { id: "cus_guest", email: "vevo@gmail.com", has_account: false }
const CORP = "Vevo@Ceg.example.invalid"
const CORP_ACCOUNT = { ...ACCOUNT, email: "vevo@ceg.example.invalid" }

/**
 * A GOOGLE-BELEPES BEFEJEZESE (card 28d69de0; a szabalyok acrobote, 2026-12-14). MI PIROSIT: ha egy megerositett jelszavas fiok jelszava torlodne; ha egy MEGEROSITETLEN jelszavas azonosito a kotes utan tovabb belephetne (a negativ eset); ha az admin
 * felhasznalo vagy MAS vevo azonositoja torlodne; ha vendeg rekordhoz kotnenk, vagy fiok nelkul az email-belepes mégis fiokot hozna letre az ASZF nelkul; ha nem Google-azonosito tokenje kotest vegezhetne; ha az ertesito elmaradna, vagy rossz allitast
 * (jelszo torolve) hordozna; ha a mar kotott azonosito ujra kotne.
 */
describe("completeGoogleLogin", () => {
  it("ties the identity to the existing ACCOUNT; a VERIFIED password identity stays, the notice says no password was removed", async () => {
    const { deps, calls } = fixture({ customers: [ACCOUNT], passwords: [PASSWORD()], confirmed: true })
    const r = await completeGoogleLogin(deps, { authIdentityId: "authid_google", create: false })
    expect(r).toEqual({ status: "linked", customer_id: "cus_1", password_removed: false })
    expect(calls.updated).toEqual([{ id: "authid_google", app_metadata: { customer_id: "cus_1" } }])
    expect(calls.deleted).toEqual([])
    expect(calls.notified).toEqual([
      { authIdentityId: "authid_google", customer_id: "cus_1", email: "vevo@gmail.com", name: expect.any(Function), password_removed: false, locale: "hu" },
    ])
    // the sender asks for the name in the order of the mail's language
    const { name } = calls.notified[0] as { name: (locale: "hu" | "en") => string | null }
    expect([name("hu"), name("en")]).toEqual(["Kovács Géza", "Géza Kovács"])
  })

  it("an UNVERIFIED password identity of that customer is removed in the same step, with the notice saying so (the negative case: its password no longer signs in)", async () => {
    const { deps, calls } = fixture({ customers: [ACCOUNT], passwords: [PASSWORD()] })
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

  it("a GUEST record (gmail) is tied and becomes an account; an account's record is not touched that way; an account wins over a guest of the same address", async () => {
    const a = fixture({ customers: [GUEST] })
    const r = await completeGoogleLogin(a.deps, { authIdentityId: "authid_google", create: false })
    expect(r).toEqual({ status: "linked", customer_id: "cus_guest", password_removed: false })
    expect(a.calls.accounts).toEqual(["cus_guest"])
    expect(a.calls.updated).toEqual([{ id: "authid_google", app_metadata: { customer_id: "cus_guest" } }])
    expect(a.calls.created).toEqual([])
    const b = fixture({ customers: [ACCOUNT], passwords: [PASSWORD()], confirmed: true })
    await completeGoogleLogin(b.deps, { authIdentityId: "authid_google", create: false })
    expect(b.calls.accounts).toEqual([])
    const c = fixture({ customers: [GUEST, ACCOUNT] })
    expect((await completeGoogleLogin(c.deps, { authIdentityId: "authid_google", create: false })).customer_id).toBe("cus_1")
  })

  it("no customer at all and no create: no_account; with create a new account from Google's claims", async () => {
    const a = fixture({ customers: [] })
    expect(await completeGoogleLogin(a.deps, { authIdentityId: "authid_google", create: false })).toEqual({
      status: "no_account",
      customer_id: null,
      password_removed: false,
      profile: { email: "vevo@gmail.com", first_name: "Géza", last_name: "Kovács" },
    })
    expect(a.calls.updated).toEqual([])
    expect(a.calls.created).toEqual([])
    const b = fixture({ customers: [] })
    const r = await completeGoogleLogin(b.deps, { authIdentityId: "authid_google", create: true })
    expect(r).toEqual({ status: "created", customer_id: "cus_new", password_removed: false })
    expect(b.calls.created).toEqual([
      { authIdentityId: "authid_google", email: "vevo@gmail.com", first_name: "Géza", last_name: "Kovács", locale: "hu", address_confirmed: true },
    ])
    expect(b.calls.notified).toEqual([])
  })

  /*
    AZ ELŐTÖLTÖTT REGISZTRÁCIÓ (Balázs 17:42, acrobot 75498). MI PIROSÍT: ha a `no_account` nem hozza a Google nevét és címét (az oldal nem tud mit előtölteni); ha a profil
    MÁS állapotnál is megjelenik (az már fiókhoz kötött vagy létrejött: a profil ott fölösleges adat); ha a megadott név nem érvényesül a fiók készítésekor (a vevő átírta a nevét,
    és mégis a Google neve kerül a fiókba); ha az üres megadott név is felülírja a Google nevét; ha a cím a megadott adatokból jönne (a cím CSAK a Google-azonosságból jöhet).
  */
  it("the registration prefill: no_account carries Google's name and address, no other state does, and the names the visitor typed are the account's", async () => {
    const none = fixture({ customers: [] })
    const r = await completeGoogleLogin(none.deps, { authIdentityId: "x", create: false })
    expect(r.profile).toEqual({ email: "vevo@gmail.com", first_name: "Géza", last_name: "Kovács" })
    const noNames = fixture({ identity: GOOGLE_IDENTITY({ user_metadata: { email: "Vevo@Gmail.com" } }), customers: [] })
    expect((await completeGoogleLogin(noNames.deps, { authIdentityId: "x", create: false })).profile).toEqual({
      email: "vevo@gmail.com",
      first_name: null,
      last_name: null,
    })
    // the other states carry no profile
    const tied = fixture({ identity: GOOGLE_IDENTITY({ app_metadata: { customer_id: "cus_1" } }), customers: [ACCOUNT] })
    expect((await completeGoogleLogin(tied.deps, { authIdentityId: "x", create: false })).profile).toBeUndefined()
    const made = fixture({ customers: [] })
    const created = await completeGoogleLogin(made.deps, { authIdentityId: "x", create: true })
    expect(created.profile).toBeUndefined()
    // the typed names win; a blank one falls back to Google's; the address is Google's, whatever is typed
    const typed = fixture({ customers: [] })
    await completeGoogleLogin(typed.deps, {
      authIdentityId: "x",
      create: true,
      names: { first_name: "Béla", last_name: "  " },
    })
    expect(typed.calls.created).toEqual([
      { authIdentityId: "authid_google", email: "vevo@gmail.com", first_name: "Béla", last_name: "Kovács", locale: "hu", address_confirmed: true },
    ])

    // the account is made with the language of the page the registration started on (card acf45cd3)
    const english = fixture({ customers: [] })
    await completeGoogleLogin(english.deps, { authIdentityId: "x", create: true, locale: "en" })
    expect(english.calls.created[0]).toMatchObject({ locale: "en" })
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

  /*
    A GOOGLE-ADATOK HELYE (Balázs valódi próbája, 2026-12-16 18:32 UTC: `no_email`). A Medusa a Google id_token adatait a PROVIDER IDENTITY `user_metadata`-jába teszi, az auth
    identitynek nincs `user_metadata`-ja. MI PIROSÍT: ha a kód az auth identity `user_metadata`-ját olvassa (a valódi alak mellett üres, minden belépés `no_email`-lel bukik); ha a
    kód a provider identityét NEM olvassa (a fixture pontosan a Medusa alakját adja); ha a keresztnév és a vezetéknév (új fiók) nem a provider identityből jön.
  */
  it("reads the address and the names from the GOOGLE PROVIDER IDENTITY, in the shape Medusa makes (the auth identity has no user_metadata)", async () => {
    // a stray user_metadata on the AUTH identity (the old, wrong place) is not read
    const wrongPlace = fixture({
      identity: {
        ...GOOGLE_IDENTITY({ user_metadata: {} }),
        user_metadata: { email: "vevo@gmail.com" },
      } as never,
    })
    await expect(completeGoogleLogin(wrongPlace.deps, { authIdentityId: "x", create: true })).rejects.toMatchObject({ code: "no_email" })
    // the real place: the account is made from the provider identity's claims
    const real = fixture({ identity: GOOGLE_IDENTITY() })
    const result = await completeGoogleLogin(real.deps, { authIdentityId: "x", create: true })
    expect(result.status).toBe("created")
    expect(real.calls.created[0]).toMatchObject({ email: "vevo@gmail.com", first_name: "Géza", last_name: "Kovács" })
  })

  it("a NON-gmail address (verified once is not a mailbox now) ties NOTHING and removes NOTHING: a confirmation link goes to the address", async () => {
    const { deps, calls } = fixture({
      identity: GOOGLE_IDENTITY({ user_metadata: { email: CORP, given_name: "Géza" } }),
      customers: [CORP_ACCOUNT],
      passwords: [PASSWORD()],
    })
    const r = await completeGoogleLogin(deps, { authIdentityId: "authid_google", create: false })
    expect(r).toEqual({ status: "confirmation_sent", customer_id: null, password_removed: false })
    expect(calls.updated).toEqual([])
    expect(calls.deleted).toEqual([])
    expect(calls.notified).toEqual([])
    expect(calls.confirmations).toEqual([
      {
        authIdentityId: "authid_google",
        customer_id: "cus_1",
        email: "vevo@ceg.example.invalid",
        to: "vevo@ceg.example.invalid",
        name: expect.any(Function),
        locale: "hu",
      },
    ])
  })

  it("the mails go to the ACCOUNT's stored address, not the Google one (barracuda 73985): the token still names the Google address", async () => {
    const stored = { ...CORP_ACCOUNT, email: "fiok-tulajdonos@ceg.example.invalid" }
    const corp = fixture({ identity: GOOGLE_IDENTITY({ user_metadata: { email: CORP } }), customers: [stored] })
    await completeGoogleLogin(corp.deps, { authIdentityId: "authid_google", create: false })
    expect(corp.calls.confirmations[0]).toMatchObject({ email: "vevo@ceg.example.invalid", to: "fiok-tulajdonos@ceg.example.invalid" })
    const gmail = fixture({ customers: [{ ...ACCOUNT, email: "fiok@gmail.com" }], passwords: [] })
    await completeGoogleLogin(gmail.deps, { authIdentityId: "authid_google", create: false })
    expect((gmail.calls.notified[0] as { email: string }).email).toBe("fiok@gmail.com")
  })

  it("the mails go in the language the storefront asked for (slice 3): the confirmation link and the notice", async () => {
    const corp = fixture({
      identity: GOOGLE_IDENTITY({ user_metadata: { email: CORP } }),
      customers: [CORP_ACCOUNT],
    })
    await completeGoogleLogin(corp.deps, { authIdentityId: "authid_google", create: false, locale: "en" })
    expect((corp.calls.confirmations[0] as { locale: string }).locale).toBe("en")
    const gmail = fixture({ customers: [ACCOUNT], passwords: [] })
    await completeGoogleLogin(gmail.deps, { authIdentityId: "authid_google", create: false, locale: "en" })
    expect((gmail.calls.notified[0] as { locale: string }).locale).toBe("en")
  })

  it("a link mail that cannot go is told as such, and still nothing is tied", async () => {
    const { deps, calls } = fixture({
      identity: GOOGLE_IDENTITY({ user_metadata: { email: CORP } }),
      customers: [CORP_ACCOUNT],
      mailGoes: false,
    })
    const r = await completeGoogleLogin(deps, { authIdentityId: "authid_google", create: true })
    expect(r.status).toBe("confirmation_unavailable")
    expect(calls.updated).toEqual([])
    expect(calls.created).toEqual([])
  })

  it("a NEW account for a non-gmail address is still made (nobody to take over), on create only", async () => {
    const { deps, calls } = fixture({
      identity: GOOGLE_IDENTITY({ user_metadata: { email: CORP, given_name: "Géza" } }),
      customers: [],
    })
    const r = await completeGoogleLogin(deps, { authIdentityId: "authid_google", create: true })
    expect(r.status).toBe("created")
    expect(calls.confirmations).toEqual([])
    // Google is no authority over it: the account waits for the mailed link like any other
    expect(calls.created[0]).toMatchObject({ address_confirmed: false })
  })

  it("the tie confirms the address, after the password is judged and removed; the tie itself is the LAST write (a run that stops is done again)", async () => {
    const { deps, calls } = fixture({ customers: [ACCOUNT], passwords: [PASSWORD()] })
    await completeGoogleLogin(deps, { authIdentityId: "authid_google", create: false })
    expect(calls.order).toEqual(["confirmed?", "remove", "confirm", "tie"])
    expect(calls.addresses).toEqual([{ id: "cus_1", takesOver: true }])
    // a guest record was nobody's account: nothing to take over
    const guest = fixture({ customers: [GUEST] })
    await completeGoogleLogin(guest.deps, { authIdentityId: "authid_google", create: false })
    expect(guest.calls.addresses).toEqual([{ id: "cus_guest", takesOver: false }])
  })

  it.each(["deleteAuthIdentities", "confirmAddress"] as const)("a failing %s leaves the identity untied and sends no notice", async (step) => {
    const { deps, calls } = fixture({ customers: [ACCOUNT], passwords: [PASSWORD()] })
    deps[step] = async () => Promise.reject(new Error("db down"))
    await expect(completeGoogleLogin(deps, { authIdentityId: "authid_google", create: false })).rejects.toThrow("db down")
    expect([calls.updated, calls.notified]).toEqual([[], []])
  })

  it("a password under another spelling of the address is the customer's too", async () => {
    const other = PASSWORD({ provider_identities: [{ id: "pi_pw", provider: "emailpass", entity_id: "Vevo@Gmail.com" }] })
    const { deps, calls } = fixture({ customers: [ACCOUNT], passwords: [other] })
    expect((await completeGoogleLogin(deps, { authIdentityId: "authid_google", create: false })).password_removed).toBe(true)
    expect(calls.deleted).toEqual([["authid_pw"]])
  })

  it("only gmail.com and googlemail.com are Google's own authority; lookalikes are not", () => {
    for (const ok of ["a@gmail.com", "A@GMAIL.COM", "a@googlemail.com"]) expect(isGoogleAuthority(ok)).toBe(true)
    for (const no of ["a@gmail.com.example.invalid", "a@notgmail.com", "a@gmail.hu", "a@ceg.example.invalid", "gmail.com"])
      expect(isGoogleAuthority(no)).toBe(false)
  })
})

describe("confirmGoogleLink (the link of the mail was opened)", () => {
  const PAYLOAD = { authIdentityId: "authid_google", customerId: "cus_1", email: "vevo@ceg.example.invalid" }
  const corpFixture = (over: Parameters<typeof fixture>[0] = {}) =>
    fixture({
      identity: GOOGLE_IDENTITY({ user_metadata: { email: CORP } }),
      customers: [CORP_ACCOUNT],
      passwords: [PASSWORD({ provider_identities: [{ id: "pi_pw", provider: "emailpass", entity_id: "vevo@ceg.example.invalid" }] })],
      ...over,
    })

  it("a blocked customer gets neither the confirmation mail nor, through an older link, the tie", async () => {
    const customers = [{ ...CORP_ACCOUNT, metadata: { unas_blocked: true } }]
    const asked = corpFixture({ customers })
    await expect(completeGoogleLogin(asked.deps, { authIdentityId: "x", create: false })).rejects.toMatchObject({ code: "no_account" })
    const clicked = corpFixture({ customers })
    await expect(confirmGoogleLink(clicked.deps, PAYLOAD)).rejects.toMatchObject({ code: "no_account" })
    for (const f of [asked, clicked]) expect([f.calls.confirmations, f.calls.updated, f.calls.deleted, f.calls.notified]).toEqual([[], [], [], []])
  })

  it("ties, removes the never-verified password identity, and notifies, exactly as the gmail path does", async () => {
    const { deps, calls } = corpFixture()
    const r = await confirmGoogleLink(deps, PAYLOAD, "en")
    expect(r).toEqual({ status: "linked", customer_id: "cus_1", password_removed: true })
    expect(calls.updated).toEqual([{ id: "authid_google", app_metadata: { customer_id: "cus_1" } }])
    expect(calls.deleted).toEqual([["authid_pw"]])
    expect(calls.notified).toEqual([
      {
        authIdentityId: "authid_google",
        customer_id: "cus_1",
        email: "vevo@ceg.example.invalid",
        name: expect.any(Function),
        password_removed: true,
        locale: "en",
      },
    ])
  })

  it("a guest record's link: ties and makes the record an account", async () => {
    const { deps, calls } = corpFixture({ customers: [{ ...CORP_ACCOUNT, has_account: false }], passwords: [] })
    expect((await confirmGoogleLink(deps, PAYLOAD)).status).toBe("linked")
    expect(calls.accounts).toEqual(["cus_1"])
  })

  it("a verified password identity stays", async () => {
    const { deps, calls } = corpFixture({ confirmed: true })
    expect((await confirmGoogleLink(deps, PAYLOAD)).password_removed).toBe(false)
    expect(calls.deleted).toEqual([])
  })

  it("opened a second time (already tied): nothing happens again", async () => {
    const { deps, calls } = corpFixture({
      identity: GOOGLE_IDENTITY({ app_metadata: { customer_id: "cus_1" }, user_metadata: { email: CORP } }),
    })
    expect((await confirmGoogleLink(deps, PAYLOAD)).status).toBe("already")
    expect(calls.updated).toEqual([])
    expect(calls.deleted).toEqual([])
  })

  it("the token's address must be the Google identity's, the account must still be there and be the token's: else nothing is tied", async () => {
    const a = corpFixture()
    await expect(confirmGoogleLink(a.deps, { ...PAYLOAD, email: "mas@ceg.example.invalid" })).rejects.toBeInstanceOf(GoogleLoginError)
    const b = corpFixture()
    await expect(confirmGoogleLink(b.deps, { ...PAYLOAD, customerId: "cus_other" })).rejects.toMatchObject({ code: "no_account" })
    const c = corpFixture({ customers: [] })
    await expect(confirmGoogleLink(c.deps, PAYLOAD)).rejects.toMatchObject({ code: "no_account" })
    const d = corpFixture({ identity: PASSWORD() })
    await expect(confirmGoogleLink(d.deps, PAYLOAD)).rejects.toMatchObject({ code: "not_google" })
    for (const f of [a, b, c, d]) {
      expect(f.calls.updated).toEqual([])
      expect(f.calls.deleted).toEqual([])
    }
  })
})

/*
  MI PIROSÍT: ha a régi boltban letiltott (átvett, `metadata.unas_blocked`) vevőhöz Google-azonosság kötődik (bármelyik úton), ha neki
  megerősítő levél megy, ha bármi íródik vagy törlődik, vagy ha a jelölés nélküli átvett vevő is kiesik.
*/
describe("a customer the old shop blocked", () => {
  const blocked = { id: "cus_1", email: "vevo@gmail.com", has_account: true, metadata: { unas_blocked: true } }
  const wrote = (f: ReturnType<typeof fixture>) => [f.calls.updated, f.calls.created, f.calls.deleted, f.calls.confirmations, f.calls.notified]

  it("gets no Google identity: not linked, not created, no mail, nothing written", async () => {
    for (const create of [false, true]) {
      const f = fixture({ customers: [blocked] })
      await expect(completeGoogleLogin(f.deps, { authIdentityId: "authid_google", create })).rejects.toMatchObject({ code: "no_account" })
      expect(wrote(f)).toEqual([[], [], [], [], []])
    }
  })

  it("is refused also when only one of the address's rows carries the mark; an unmarked customer is linked", async () => {
    const guest = { id: "cus_g", email: "vevo@gmail.com", has_account: false }
    const mixed = fixture({ customers: [guest, blocked] })
    await expect(completeGoogleLogin(mixed.deps, { authIdentityId: "x", create: false })).rejects.toBeInstanceOf(GoogleLoginError)
    const ok = fixture({ customers: [{ ...blocked, metadata: { unas_customer_id: "1" } }] })
    expect((await completeGoogleLogin(ok.deps, { authIdentityId: "x", create: false })).status).toBe("linked")
  })
})
