import { Modules } from "@medusajs/framework/utils"

import { isOwnerlessIdentity, lazyPasswordDeps } from "../deps"
import {
  accountWithoutPassword,
  type ImportedCustomer,
  type LazyPasswordDeps,
  lazySignIn,
  preparePasswordReset,
  signUpRefused,
} from "../lazy-password"
import { OsUnasLoginUnavailable, checkUnasPassword, osUnasLoginConfig } from "../os-check"

/*
  WHAT TURNS THIS RED (V1 K6 slice 2; barracuda 74709): the transfer for a customer that was not imported, while the switch is off,
  for a blocked one, or over an existing real password; the TYPED username sent to the UNAS instead of the stored one; a password
  saved on a "no" or on an OS failure; the address not lower-cased for an imported customer (the stock lookup is exact); a sign-up
  allowed for an imported address; no placeholder for the forgotten password; a placeholder still taken as one after the customer set
  a new password through the reset mail; an identity nobody signs in with taken for a password, or an admin's or a living customer's for nobody's;
  a non-https OS address; an OS answer other than a boolean taken as one. Everything is made up.
*/
const customer: ImportedCustomer = { id: "cus_1", unas_username: "anna@example.test", blocked: false, metadata: { unas_customer_id: "101" } }

const fake = (o: { customer?: ImportedCustomer | null; own?: { id: string; confirmed: boolean } | null; identity?: { placeholder: boolean; ownerless?: boolean } | null; unas?: boolean | Error } = {}) => {
  const calls: string[] = []
  const deps: LazyPasswordDeps = {
    importedCustomer: async (email) => {
      calls.push(`find ${email}`)
      return o.customer === undefined ? customer : o.customer
    },
    ownAccount: async (email) => {
      calls.push(`own ${email}`)
      return o.own ?? null
    },
    passwordIdentity: async (id) => {
      calls.push(`identity ${id}`)
      return o.identity ? { id: "ai_old", ownerless: false, ...o.identity } : null
    },
    checkUnas: async (user, password) => {
      calls.push(`check ${user} ${password}`)
      if (o.unas instanceof Error) throw o.unas
      return o.unas ?? true
    },
    createIdentity: async (id, password, cid, placeholder) => {
      calls.push(`create ${id} ${password} ${cid} ${placeholder}`)
    },
    replacePlaceholder: async (id, password, cid) => {
      calls.push(`replace ${id} ${password} ${cid}`)
    },
    deleteIdentity: async (id) => {
      calls.push(`delete ${id}`)
    },
    markTransferred: async (c) => {
      calls.push(`mark ${c.id}`)
    },
  }
  return { deps, calls }
}

describe("lazySignIn", () => {
  it("an imported customer's right old password: checked with the STORED username, saved, marked; the address lower-cased", async () => {
    const f = fake()
    expect(await lazySignIn(f.deps, { email: "Anna@Example.TEST", password: "regi" }, true)).toEqual({
      email: "anna@example.test",
      outcome: "transferred",
    })
    expect(f.calls).toEqual([
      "find anna@example.test",
      "identity anna@example.test",
      "check anna@example.test regi",
      "create anna@example.test regi cus_1 false",
      "mark cus_1",
    ])
  })

  it("the stored username is used even when it is not the address", async () => {
    const f = fake({ customer: { ...customer, unas_username: "anna_regi" } })
    await lazySignIn(f.deps, { email: "anna@example.test", password: "x" }, true)
    expect(f.calls).toContain("check anna_regi x")
  })

  it("nothing is saved: not imported (address untouched), switched off, blocked, a real password already, a no, an OS failure", async () => {
    const cases: [ReturnType<typeof fake>, boolean, string, string][] = [
      [fake({ customer: null }), true, "not_imported", "Anna@Example.TEST"],
      [fake(), false, "off", "anna@example.test"],
      [fake({ customer: { ...customer, blocked: true } }), true, "blocked", "anna@example.test"],
      [fake({ identity: { placeholder: false } }), true, "has_password", "anna@example.test"],
      [fake({ unas: false }), true, "invalid", "anna@example.test"],
      [fake({ unas: new OsUnasLoginUnavailable("HTTP_503") }), true, "unavailable", "anna@example.test"],
    ]
    for (const [f, on, outcome, email] of cases) {
      expect(await lazySignIn(f.deps, { email: "Anna@Example.TEST", password: "regi" }, on)).toEqual({ email, outcome })
      expect([outcome, f.calls.filter((c) => /^(create|replace|mark)/.test(c))]).toEqual([outcome, []])
    }
  })

  it("over the forgotten-password placeholder, a right old password REPLACES it", async () => {
    const f = fake({ identity: { placeholder: true } })
    expect((await lazySignIn(f.deps, { email: "anna@example.test", password: "regi" }, true)).outcome).toBe("transferred")
    expect(f.calls.filter((c) => /^(create|replace)/.test(c))).toEqual(["replace anna@example.test regi cus_1"])
  })

  it("an identity nobody signs in with is no password: after the right old one it goes and a new one is made, a wrong one leaves it", async () => {
    const f = fake({ identity: { placeholder: false, ownerless: true } })
    expect((await lazySignIn(f.deps, { email: "anna@example.test", password: "regi" }, true)).outcome).toBe("transferred")
    expect(f.calls.slice(-3)).toEqual(["delete ai_old", "create anna@example.test regi cus_1 false", "mark cus_1"])
    const wrong = fake({ identity: { placeholder: false, ownerless: true }, unas: false })
    expect((await lazySignIn(wrong.deps, { email: "anna@example.test", password: "x" }, true)).outcome).toBe("invalid")
    expect(wrong.calls.filter((c) => /^(create|replace|delete)/.test(c))).toEqual([])
  })
})

describe("sign-up and forgotten password", () => {
  it("a sign-up with an imported address (any letter case) is refused; another is not", async () => {
    expect(await signUpRefused(fake().deps, "ANNA@example.test")).toBe(true)
    expect(await signUpRefused(fake({ customer: null }).deps, "uj@example.test")).toBe(false)
  })

  it("the forgotten password makes a placeholder (random, 43 characters) only for an imported customer without an identity", async () => {
    const f = fake()
    expect(await preparePasswordReset(f.deps, "Anna@Example.test")).toBe("placeholder_made")
    const create = f.calls.find((c) => c.startsWith("create "))!.split(" ")
    expect([create[1], create[2]!.length, create[3], create[4]]).toEqual(["anna@example.test", 43, "cus_1", "true"])
    expect(await preparePasswordReset(fake({ identity: { placeholder: false } }).deps, "anna@example.test")).toBe("has_identity")
    expect(await preparePasswordReset(fake({ customer: null }).deps, "x@example.test")).toBe("not_known")
    expect(await preparePasswordReset(fake({ customer: { ...customer, blocked: true } }).deps, "anna@example.test")).toBe("blocked")
  })
})

describe("forgotten password over an identity nobody signs in with", () => {
  it.each([true, false])("it goes and the customer's own placeholder is made (placeholder before: %s)", async (placeholder) => {
    const f = fake({ identity: { placeholder, ownerless: true } })
    expect(await preparePasswordReset(f.deps, "Anna@Example.test")).toBe("placeholder_made")
    expect(f.calls.at(-2)).toBe("delete ai_old")
    expect(f.calls.at(-1)).toMatch(/^create anna@example.test \S{43} cus_1 true$/)
  })

  it("not for a blocked customer or one that was not imported", async () => {
    for (const other of [{ ...customer, blocked: true }, null]) {
      const f = fake({ customer: other, identity: { placeholder: false, ownerless: true } })
      await preparePasswordReset(f.deps, "anna@example.test")
      expect(f.calls.filter((c) => /^(create|replace|delete)/.test(c))).toEqual([])
    }
  })
})

describe("whose an identity is", () => {
  const living = (id: string) => id === "cus_1"
  it.each([
    [null, true],
    [{}, true],
    [{ customer_id: null, unas_placeholder: "f" }, true],
    [{ customer_id: "cus_deleted" }, true],
    [{ customer_id: "cus_1" }, false],
    [{ customer_id: null, user_id: "user_1" }, false],
    [{ customer_id: "cus_deleted", user_id: "user_1" }, false],
    [{ courier_id: "c_1" }, false],
  ])("%j: nobody's %s", (metadata, nobodys) => {
    expect(isOwnerlessIdentity(metadata, living)).toBe(nobodys)
  })
})

describe("an account without a password", () => {
  const google = { customer: null, own: { id: "cus_9", confirmed: true } }
  it("the letter's way opens for it, over nothing or over an identity nobody signs in with", async () => {
    const f = fake(google)
    expect(await preparePasswordReset(f.deps, "Anna@example.test")).toBe("placeholder_made")
    expect(f.calls.at(-1)).toMatch(/^create anna@example.test \S{43} cus_9 true$/)
    expect(await preparePasswordReset(fake({ ...google, identity: { placeholder: false, ownerless: true } }).deps, "anna@example.test")).toBe("placeholder_made")
    expect(await preparePasswordReset(fake({ ...google, identity: { placeholder: false } }).deps, "anna@example.test")).toBe("has_identity")
  })

  it("a blocked imported customer is not taken for one", async () => {
    expect(await preparePasswordReset(fake({ customer: { ...customer, blocked: true }, own: { id: "cus_1", confirmed: true } }).deps, "anna@example.test")).toBe("blocked")
  })

  it("a sign-up is refused for it only while it has no password", async () => {
    expect(await accountWithoutPassword(fake(google).deps, "ANNA@example.test")).toBe(true)
    expect(await accountWithoutPassword(fake({ ...google, identity: { placeholder: false, ownerless: true } }).deps, "anna@example.test")).toBe(true)
    expect(await accountWithoutPassword(fake({ ...google, identity: { placeholder: false } }).deps, "anna@example.test")).toBe(false)
    expect(await accountWithoutPassword(fake({ customer: null }).deps, "uj@example.test")).toBe(false)
  })

  it("before its address is confirmed the sign-up is refused all the same, and the letter's way stays closed", async () => {
    const f = fake({ customer: null, own: { id: "cus_9", confirmed: false } })
    expect(await accountWithoutPassword(f.deps, "anna@example.test")).toBe(true)
    expect(await preparePasswordReset(f.deps, "anna@example.test")).toBe("not_known")
    expect(f.calls.filter((call) => !/^(own|find|identity) /.test(call))).toEqual([])
  })
})

describe("the OS check", () => {
  const ok = { ACROPORA_OS_UNAS_LOGIN_URL: "https://os.example.test/api/integrations/webshop-unas-login/", ACROPORA_OS_UNAS_LOGIN_TOKEN: "t" } as NodeJS.ProcessEnv
  it("only an https address with a token is a configuration", () => {
    expect(osUnasLoginConfig(ok)).toEqual({ url: "https://os.example.test/api/integrations/webshop-unas-login", token: "t" })
    expect(osUnasLoginConfig({ ...ok, ACROPORA_OS_UNAS_LOGIN_URL: "http://os.example.test/x" })).toBeNull()
    expect(osUnasLoginConfig({ ...ok, ACROPORA_OS_UNAS_LOGIN_TOKEN: "" })).toBeNull()
  })

  it("posts the username and the password with the token, and takes only a boolean `valid`", async () => {
    const seen: { url: string; init: { headers: Record<string, string>; body: string } }[] = []
    const answer = (status: number, body: unknown) => async (url: string, init: never) => {
      seen.push({ url, init })
      return { status, json: async () => body }
    }
    const config = osUnasLoginConfig(ok)
    expect(await checkUnasPassword(config, "anna", "regi", answer(200, { valid: true }))).toBe(true)
    expect(seen[0]!.url).toBe("https://os.example.test/api/integrations/webshop-unas-login/check")
    expect(seen[0]!.init.headers.authorization).toBe("Bearer t")
    expect(JSON.parse(seen[0]!.init.body)).toEqual({ username: "anna", password: "regi" })
    expect(await checkUnasPassword(config, "anna", "regi", answer(200, { valid: false }))).toBe(false)
    for (const [status, body] of [[200, { valid: "true" }], [200, null], [503, { valid: true }], [401, {}]] as const)
      await expect(checkUnasPassword(config, "a", "b", answer(status, body))).rejects.toBeInstanceOf(OsUnasLoginUnavailable)
    await expect(checkUnasPassword(config, "a", "b", async () => { throw new Error("ECONNRESET") })).rejects.toBeInstanceOf(OsUnasLoginUnavailable)
    await expect(checkUnasPassword(null, "a", "b")).rejects.toBeInstanceOf(OsUnasLoginUnavailable)
  })
})

describe("deps: the placeholder's mark is its own hash's fingerprint", () => {
  it("is a placeholder while the hash is the one it was made with, and no longer after the customer set a new password", async () => {
    let providerMetadata: Record<string, unknown> = {}
    let appMetadata: Record<string, unknown> | null = null
    let living = ["cus_1"]
    const customers = { listCustomers: async ({ id }: { id: string }) => living.filter((one) => one === id) }
    const auth = {
      register: async (_p: string, data: { body: { password: string } }) => {
        providerMetadata = { password: `scrypt(${data.body.password})` }
        return { success: true, authIdentity: { id: "ai_1" } }
      },
      listProviderIdentities: async () => [{ provider_metadata: providerMetadata, auth_identity: { id: "ai_1", app_metadata: appMetadata } }],
      updateAuthIdentities: async (data: { app_metadata: Record<string, unknown> }) => {
        // as the module does: what is not named stays
        appMetadata = { ...appMetadata, ...data.app_metadata }
      },
      updateProvider: async (_p: string, data: { password: string }) => {
        providerMetadata = { password: `scrypt(${data.password})` }
        return { success: true }
      },
    }
    const scope = { resolve: (k: string) => (k === Modules.AUTH ? auth : customers) } as never
    const deps = lazyPasswordDeps(scope, {})
    await deps.createIdentity("anna@example.test", "random-placeholder", "cus_1", true)
    expect(appMetadata).toMatchObject({ customer_id: "cus_1", unas_placeholder: expect.stringMatching(/^[0-9a-f]{64}$/) })
    expect(await deps.passwordIdentity("anna@example.test")).toEqual({ id: "ai_1", placeholder: true, ownerless: false })
    // the reset mail's stock route sets a new password: the hash changes, app_metadata does not
    providerMetadata = { password: "scrypt(uj-sajat-jelszo)" }
    expect(await deps.passwordIdentity("anna@example.test")).toEqual({ id: "ai_1", placeholder: false, ownerless: false })
    // a right old password over a still-valid placeholder replaces it and drops the mark
    providerMetadata = { password: "scrypt(random-placeholder)" }
    await deps.replacePlaceholder("anna@example.test", "regi", "cus_1")
    expect(appMetadata).toEqual({ customer_id: "cus_1", unas_placeholder: null })
    expect(await deps.passwordIdentity("anna@example.test")).toEqual({ id: "ai_1", placeholder: false, ownerless: false })

    // its customer is deleted
    living = []
    expect(await deps.passwordIdentity("anna@example.test")).toEqual({ id: "ai_1", placeholder: false, ownerless: true })
  })
})
