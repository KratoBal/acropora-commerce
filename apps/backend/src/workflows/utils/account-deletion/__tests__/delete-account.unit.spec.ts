import {
  type AccountDeletionDeps,
  type DeletionAuthIdentity,
  type DeletionCustomer,
  LOYALTY_FORFEIT_REASON,
  deleteCustomerAccount,
  deletedEmailOf,
} from "../delete-account"

/**
 * THE CUSTOMER'S OWN ACCOUNT DELETION (Balázs's mail text 4, 2026-12-17; acrobot 76148-76152). What must fail: a personal field left on the row
 * (name, e-mail, phone, company, metadata); an address kept; the row not soft-deleted; a sign-in left (the password or the Google identity); an
 * admin's shared identity DELETED instead of untied (the admin would lose the login); the points kept, or forfeited without a ledger row, or a
 * zero row written for nothing; the newsletter left subscribed; the mail address read AFTER the anonymization (the mail would go to the
 * placeholder); the money and the list touched after the sign-in is gone (a failure there would leave an account that cannot be deleted again);
 * an OS failure undoing the deletion.
 */
const NOW = new Date("2026-12-17T15:10:00.000Z")

const fakes = (
  over: {
    customer?: DeletionCustomer | null
    identities?: DeletionAuthIdentity[]
    balance?: number
    newsletter?: boolean
    os?: "sent" | "skipped" | "failed"
    /** the auth deletion throws this many times first */
    authFailures?: number
    ownerless?: string[]
    live?: boolean
  } = {}
) => {
  const log: string[] = []
  let authFailures = over.authFailures ?? 0
  let row: DeletionCustomer | null =
    over.customer === undefined
      ? {
          id: "cus_1",
          deleted: false,
          email: "anna@example.hu",
          first_name: "Anna",
          last_name: "Kiss",
          addresses: [{ id: "addr_1" }, { id: "addr_2" }],
        }
      : over.customer
  // what the auth module keeps: an update MERGES app_metadata into the stored one (mikro-orm assign, mergeObjectProperties)
  const stored = new Map((over.identities ?? []).map((identity) => [identity.id, { ...identity.app_metadata }]))
  const deps: AccountDeletionDeps = {
    customer: async (id) => {
      log.push(`read ${id}`)
      return row
    },
    authIdentitiesOf: async (id) => {
      log.push(`identities ${id}`)
      return over.identities ?? [{ id: "authid_pw", app_metadata: { customer_id: "cus_1" } }]
    },
    updateAuthIdentity: async (id, meta) => {
      stored.set(id, { ...stored.get(id), ...meta })
      log.push(`untie ${id}`)
    },
    deleteAuthIdentities: async (ids) => {
      if (authFailures > 0) {
        authFailures -= 1
        throw new Error("auth down")
      }
      log.push(`delete-auth ${ids.join(",")}`)
    },
    loyaltyBalance: async () => over.balance ?? 0,
    loyaltyForfeit: async (id, points, reason) => {
      log.push(`forfeit ${id} ${points} ${reason === LOYALTY_FORFEIT_REASON ? "reason" : reason}`)
    },
    unsubscribeNewsletter: async (email, now) => {
      log.push(`newsletter ${email} ${now.toISOString()}`)
      return over.newsletter ?? false
    },
    deleteAddresses: async (ids) => {
      log.push(`delete-addresses ${ids.join(",")}`)
      if (row) row = { ...row, addresses: [] }
    },
    anonymize: async (id, data) => {
      log.push(`anonymize ${id} ${JSON.stringify(data)}`)
      if (row) row = { ...row, email: data.email, first_name: null, last_name: null, metadata: data.metadata }
    },
    anonymizeDeleted: async (id, data) => {
      log.push(`anonymize-deleted ${id} ${data.email} ${data.metadata.account_deleted_at}`)
      if (row) row = { ...row, email: data.email, first_name: null, last_name: null, metadata: data.metadata, addresses: [] }
    },
    liveAccountAt: async () => over.live ?? false,
    ownerlessAuthIdentitiesOf: async (email) => {
      log.push(`ownerless ${email}`)
      return over.ownerless ?? []
    },
    softDelete: async (id) => {
      log.push(`soft-delete ${id}`)
      if (row) row = { ...row, deleted: true }
    },
    notifyOs: async (id) => {
      log.push(`os ${id}`)
      return over.os ?? "sent"
    },
    markOsNotified: async (id, now) => {
      log.push(`os-marked ${id} ${now.toISOString()}`)
    },
    scrubAccountMails: async (id) => {
      log.push(`scrub-mails ${id}`)
      return 2
    },
  }
  return { deps, log, stored }
}

describe("deleteCustomerAccount", () => {
  it("forfeits the points with a ledger row, leaves the list, removes the addresses, anonymizes and soft-deletes the row, then the sign-in, then tells the OS", async () => {
    const { deps, log } = fakes({ balance: 340, newsletter: true })
    const result = await deleteCustomerAccount("cus_1", deps, NOW)
    expect(log).toEqual([
      "read cus_1",
      "forfeit cus_1 -340 reason",
      "newsletter anna@example.hu 2026-12-17T15:10:00.000Z",
      "delete-addresses addr_1,addr_2",
      `anonymize cus_1 ${JSON.stringify({
        email: "torolt-cus_1@torolt.invalid",
        first_name: null,
        last_name: null,
        phone: null,
        company_name: null,
        metadata: { account_deleted_at: "2026-12-17T15:10:00.000Z", os_notified: false },
      })}`,
      "soft-delete cus_1",
      "scrub-mails cus_1",
      "identities cus_1",
      "delete-auth authid_pw",
      "ownerless anna@example.hu",
      "os cus_1",
      "os-marked cus_1 2026-12-17T15:10:00.000Z",
    ])
    // the mail's address and name were read BEFORE the row was emptied
    expect(result).toEqual({
      repeated: false,
      liveAccount: false,
      email: "anna@example.hu",
      first_name: "Anna",
      last_name: "Kiss",
      // no language stored on the account: the notice stays Hungarian
      language: null,
      loyaltyForfeited: 340,
      newsletterLeft: true,
      authIdentitiesDeleted: 1,
      authIdentitiesUnlinked: 0,
      mailsScrubbed: 2,
      os: "sent",
    })
  })

  // card acf45cd3: the language is read from the row before the anonymizing write
  it("carries the account's language for the deletion notice", async () => {
    const { deps } = fakes({
      customer: { id: "cus_1", deleted: false, email: "anna@example.hu", first_name: "Anna", last_name: "Kiss", addresses: [], metadata: { storefront_locale: "en" } },
    })
    expect((await deleteCustomerAccount("cus_1", deps)).language).toBe("en")
  })

  it("deletes every sign-in of the customer (password and Google), and only unties one an admin also signs in with", async () => {
    const { deps, log, stored } = fakes({
      identities: [
        { id: "authid_pw", app_metadata: { customer_id: "cus_1" } },
        { id: "authid_google", app_metadata: { customer_id: "cus_1" } },
        { id: "authid_admin", app_metadata: { customer_id: "cus_1", user_id: "user_9" } },
      ],
    })
    const result = await deleteCustomerAccount("cus_1", deps, NOW)
    expect(log).toContain("untie authid_admin")
    expect(stored.get("authid_admin")).toEqual({ customer_id: null, user_id: "user_9" })
    expect(log).toContain("delete-auth authid_pw,authid_google")
    expect(log.some((line) => line.startsWith("delete-auth") && line.includes("authid_admin"))).toBe(false)
    expect(result.authIdentitiesDeleted).toBe(2)
    expect(result.authIdentitiesUnlinked).toBe(1)
  })

  it("writes no ledger row for a zero balance, skips the list without an e-mail and the addresses when there are none", async () => {
    const { deps, log } = fakes({
      customer: { id: "cus_1", deleted: false, email: null, first_name: null, last_name: null, addresses: [] },
      balance: 0,
    })
    const result = await deleteCustomerAccount("cus_1", deps, NOW)
    expect(log.some((line) => line.startsWith("forfeit"))).toBe(false)
    expect(log.some((line) => line.startsWith("newsletter"))).toBe(false)
    expect(log.some((line) => line.startsWith("delete-addresses"))).toBe(false)
    expect(result).toMatchObject({ email: null, first_name: null, last_name: null, loyaltyForfeited: 0, newsletterLeft: false })
  })

  it("an OS that does not answer does not undo the deletion, and the row stays marked for the retry (not marked notified)", async () => {
    for (const os of ["failed", "skipped"] as const) {
      const { deps, log } = fakes({ os })
      const result = await deleteCustomerAccount("cus_1", deps, NOW)
      expect(log).toContain("soft-delete cus_1")
      expect(log).toContain("delete-auth authid_pw")
      expect(log.some((line) => line.startsWith("os-marked"))).toBe(false)
      expect(log.some((line) => line.includes('"os_notified":false'))).toBe(true)
      expect(result.os).toBe(os)
    }
  })

  /*
    A REPEAT FINISHES A DELETION STOPPED ON THE WAY (barracuda 76187, 1): the sign-in deletion fails after the row is anonymized and
    soft-deleted; the customer can still sign in, and the second request must find the row and finish, without writing it again.
  */
  it("a second request after a failed sign-in deletion finds the soft-deleted row and finishes, writing the row only once", async () => {
    const { deps, log } = fakes({ balance: 340, authFailures: 1 })
    await expect(deleteCustomerAccount("cus_1", deps, NOW)).rejects.toThrow("auth down")
    const second = await deleteCustomerAccount("cus_1", deps, NOW)
    expect(log.filter((line) => line.startsWith("anonymize"))).toHaveLength(1)
    expect(log.filter((line) => line.startsWith("soft-delete"))).toHaveLength(1)
    expect(log).toContain("delete-auth authid_pw")
    expect(log).toContain("os cus_1")
    // the address is gone by then: the repeat mails nothing
    expect(second).toMatchObject({ email: null, first_name: null, last_name: null, authIdentitiesDeleted: 1 })
  })

  it("an account nobody has signed in to is deleted, and a sign-in under its address that belongs to nobody goes with it", async () => {
    const { deps, log } = fakes({ identities: [], ownerless: ["authid_half"] })
    const result = await deleteCustomerAccount("cus_1", deps, NOW)
    expect(log).toContain("soft-delete cus_1")
    expect(log.filter((line) => line.startsWith("delete-auth"))).toEqual(["delete-auth authid_half"])
    expect(result).toMatchObject({ repeated: false, email: "anna@example.hu", authIdentitiesDeleted: 1 })
  })

  const placeholder = "torolt-cus_1@torolt.invalid"
  const marks = { account_deleted_at: "2026-12-16T08:00:00.000Z", os_notified: false }
  const named = { id: "cus_1", first_name: "Anna", last_name: "Kiss", addresses: [{ id: "addr_1" }] }

  it("a row soft-deleted for another reason, its name and address still on it, is anonymized and its customer told", async () => {
    const { deps, log } = fakes({ customer: { ...named, deleted: true, email: "anna@example.hu", metadata: { unas_customer_id: "1" } } })
    const result = await deleteCustomerAccount("cus_1", deps, NOW)
    expect(log).toContain(`anonymize-deleted cus_1 ${placeholder} 2026-12-17T15:10:00.000Z`)
    expect(log.some((line) => /^(anonymize |delete-addresses|soft-delete)/.test(line))).toBe(false)
    expect(result).toMatchObject({ repeated: false, email: "anna@example.hu", first_name: "Anna" })
  })

  it("the mark alone does not make a row empty: one that still has its address is anonymized", async () => {
    const { deps, log } = fakes({ customer: { ...named, deleted: true, email: "anna@example.hu", metadata: marks } })
    await deleteCustomerAccount("cus_1", deps, NOW)
    expect(log).toContain(`anonymize-deleted cus_1 ${placeholder} 2026-12-17T15:10:00.000Z`)
  })

  it.each([
    ["the row anonymized, not soft-deleted", { deleted: false, email: placeholder, metadata: marks }, ["soft-delete cus_1"]],
    [
      "stopped between the address and the metadata",
      { deleted: false, email: placeholder, metadata: { unas_customer_id: "1" } },
      [expect.stringMatching(/^anonymize cus_1 /), "soft-delete cus_1"],
    ],
    ["finished", { deleted: true, email: placeholder, metadata: marks }, []],
  ])("a repeat writes only what is left: %s", async (_name, state, writes) => {
    const { deps, log } = fakes({ customer: { ...named, addresses: [], ...state } })
    const result = await deleteCustomerAccount("cus_1", deps, NOW)
    expect(log.filter((line) => /^(anonymize|soft-delete)/.test(line))).toEqual(writes)
    expect(log).toContain("delete-auth authid_pw")
    expect(result).toMatchObject({ repeated: true, email: null, first_name: null })
  })

  it("an unknown customer is a not-found and nothing is touched", async () => {
    const { deps, log } = fakes({ customer: null })
    await expect(deleteCustomerAccount("cus_x", deps, NOW)).rejects.toThrow("Customer not found")
    expect(log).toEqual(["read cus_x"])
  })

  it("the placeholder address is per customer and never deliverable", () => {
    expect(deletedEmailOf("cus_01ABC")).toBe("torolt-cus_01ABC@torolt.invalid")
  })
})
