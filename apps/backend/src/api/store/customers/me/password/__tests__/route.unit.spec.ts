import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { getAuthContextFromJwtToken } from "@medusajs/framework/http"

import middlewares from "../../../../../middlewares"
import { POST } from "../route"
import { StoreChangePassword } from "../validators"

const notifyPasswordChanged = jest.fn()
jest.mock("../../../../../../workflows/utils/webshop-mail/account-mails", () => ({
  notifyPasswordChanged: (...args: unknown[]) => notifyPasswordChanged(...args),
}))
beforeEach(() => notifyPasswordChanged.mockReset().mockResolvedValue({ sent: true }))

/**
 * A CUSTOMER CHANGES ONLY THEIR OWN PASSWORD, AND ONLY WITH THE CURRENT ONE.
 *
 * The auth module is faked the way it answers: two password identities, each
 * with its own email and password. What must fail: a wrong current password
 * writes nothing; the identity comes from the SESSION, never from the body; a
 * successful check for another identity writes nothing.
 */

const SECRET = "s".repeat(40)

type Identity = { authId: string; email: string; password: string }

const IDENTITIES: Identity[] = [
  { authId: "authid_a", email: "a@example.hu", password: "regi-a" },
  { authId: "authid_b", email: "b@example.hu", password: "regi-b" },
  // the notice tests' own account: the attempt limit counts per account, and the older tests spend A's and B's tries
  { authId: "authid_c", email: "c@example.hu", password: "regi-c" },
  { authId: "authid_d", email: "d@example.hu", password: "regi-d" },
]

function request(
  authIdentityId: string | undefined,
  body: { current_password: string; new_password: string },
  options: { checkReturnsId?: string; updateFails?: boolean } = {},
) {
  const updates: unknown[] = []
  const checked: unknown[] = []
  const auth = {
    // like the database: a key that is not in the filter does not narrow it
    listProviderIdentities: async (filter: {
      auth_identity_id?: string
      provider?: string
    }) =>
      IDENTITIES.filter(
        (i) =>
          (filter.auth_identity_id === undefined ||
            i.authId === filter.auth_identity_id) &&
          (filter.provider === undefined || filter.provider === "emailpass"),
      ).map((i) => ({ entity_id: i.email, auth_identity_id: i.authId })),
    authenticate: async (
      provider: string,
      data: { body: { email: string; password: string } },
    ) => {
      checked.push({ provider, ...data.body })
      const found = IDENTITIES.find(
        (i) => i.email === data.body.email && i.password === data.body.password,
      )
      if (!found) return { success: false, error: "Invalid email or password" }
      return {
        success: true,
        authIdentity: { id: options.checkReturnsId ?? found.authId },
      }
    },
    updateProvider: async (provider: string, data: unknown) => {
      if (options.updateFails) return { success: false, error: "db down" }
      updates.push({ provider, data })
      return { success: true, authIdentity: {} }
    },
  }
  const req = {
    auth_context: authIdentityId
      ? { actor_id: "cus_x", actor_type: "customer", auth_identity_id: authIdentityId, auth_provider: "emailpass", iat: 1000, exp: 2000 }
      : undefined,
    validatedBody: body,
    scope: {
      resolve: (key: string) => {
        if (key === Modules.AUTH) return auth
        if (key === ContainerRegistrationKeys.CONFIG_MODULE)
          return { projectConfig: { http: { jwtSecret: SECRET, jwtExpiresIn: "1d" } } }
        throw new Error(`unexpected resolve ${key}`)
      },
    },
  }
  const res = {
    body: undefined as unknown,
    json(b: unknown) {
      this.body = b
    },
  }
  return { req, res, updates, checked }
}

const run = async (...args: Parameters<typeof request>) => {
  const call = request(...args)
  const error = await POST(call.req as never, call.res as never).then(
    () => null,
    (e: MedusaError) => e,
  )
  return { ...call, error }
}

describe("POST /store/customers/me/password", () => {
  it("changes the password when the current one is right", async () => {
    const { res, updates, checked, error } = await run("authid_a", {
      current_password: "regi-a",
      new_password: "uj-jelszo",
    })
    expect(error).toBeNull()
    expect(res.body).toEqual({ success: true, token: expect.any(String) })
    expect(checked).toEqual([
      { provider: "emailpass", email: "a@example.hu", password: "regi-a" },
    ])
    expect(updates).toEqual([
      {
        provider: "emailpass",
        data: { entity_id: "a@example.hu", password: "uj-jelszo" },
      },
    ])
  })

  it("answers with the same sign-in made now: the old one ends with the change (refuse-stale-sign-in.ts)", async () => {
    const before = Math.floor(Date.now() / 1000)
    const { res } = await run("authid_d", { current_password: "regi-d", new_password: "uj-jelszo" })
    const claims = getAuthContextFromJwtToken(`Bearer ${(res.body as { token: string }).token}`, SECRET, ["bearer"], ["customer"]) as never as {
      iat: number
      exp: number
    }
    expect(claims).toMatchObject({ actor_id: "cus_x", actor_type: "customer", auth_identity_id: "authid_d", auth_provider: "emailpass" })
    expect(claims.iat).toBeGreaterThanOrEqual(before)
    expect(claims.exp - claims.iat).toBe(24 * 60 * 60)
  })

  it("a change mails the notice to the SESSION's identity (card cdb171a9); a refused or failed change mails nothing", async () => {
    await run("authid_c", { current_password: "regi-c", new_password: "uj-jelszo" })
    expect(notifyPasswordChanged).toHaveBeenCalledTimes(1)
    expect(notifyPasswordChanged.mock.calls[0][1]).toMatchObject({ email: "c@example.hu", changed_at: expect.any(Number) })
    notifyPasswordChanged.mockClear()
    await run("authid_c", { current_password: "rossz", new_password: "uj-jelszo" })
    await run("authid_c", { current_password: "regi-c", new_password: "uj-jelszo" }, { updateFails: true })
    expect(notifyPasswordChanged).not.toHaveBeenCalled()
  })

  it("the notice speaks the language of the page", async () => {
    await run("authid_c", { current_password: "regi-c", new_password: "uj-jelszo", locale: "en" })
    expect(notifyPasswordChanged.mock.calls[0][1]).toMatchObject({ language: "en" })
    const body = { current_password: "regi-c", new_password: "uj-jelszo-12" }
    expect([undefined, "hu", "en", "de"].map((locale) => StoreChangePassword.safeParse({ ...body, locale }).success)).toEqual([true, true, true, false])
  })

  it("a notice that rejects does not fail the change", async () => {
    notifyPasswordChanged.mockRejectedValue(new Error("down"))
    const { res, error } = await run("authid_c", { current_password: "regi-c", new_password: "uj-jelszo" })
    expect(error).toBeNull()
    expect(res.body).toEqual({ success: true, token: expect.any(String) })
  })

  it("B's session changes B's password, not the first identity found", async () => {
    const { updates, error } = await run("authid_b", {
      current_password: "regi-b",
      new_password: "uj-jelszo",
    })
    expect(error).toBeNull()
    expect(updates).toEqual([
      {
        provider: "emailpass",
        data: { entity_id: "b@example.hu", password: "uj-jelszo" },
      },
    ])
  })

  it("refuses a wrong current password with 400 and writes nothing", async () => {
    const { res, updates, error } = await run("authid_a", {
      current_password: "rossz",
      new_password: "uj-jelszo",
    })
    expect(error?.type).toBe(MedusaError.Types.INVALID_DATA)
    expect(res.body).toBeUndefined()
    expect(updates).toEqual([])
  })

  it("checks the session's own identity: B's password does not open A's account", async () => {
    const { updates, checked, error } = await run("authid_a", {
      current_password: "regi-b",
      new_password: "uj-jelszo",
    })
    expect(error?.type).toBe(MedusaError.Types.INVALID_DATA)
    expect(checked).toEqual([
      { provider: "emailpass", email: "a@example.hu", password: "regi-b" },
    ])
    expect(updates).toEqual([])
  })

  it("writes nothing when the check succeeds for another identity", async () => {
    const { updates, error } = await run(
      "authid_a",
      { current_password: "regi-a", new_password: "uj-jelszo" },
      { checkReturnsId: "authid_b" },
    )
    expect(error?.type).toBe(MedusaError.Types.INVALID_DATA)
    expect(updates).toEqual([])
  })

  it("refuses an account with no password sign-in", async () => {
    const { updates, checked, error } = await run("authid_nincs", {
      current_password: "regi-a",
      new_password: "uj-jelszo",
    })
    expect(error?.type).toBe(MedusaError.Types.NOT_ALLOWED)
    expect(checked).toEqual([])
    expect(updates).toEqual([])
  })

  it("refuses a request without a session", async () => {
    const { updates, error } = await run(undefined, {
      current_password: "regi-a",
      new_password: "uj-jelszo",
    })
    expect(error?.type).toBe(MedusaError.Types.UNAUTHORIZED)
    expect(updates).toEqual([])
  })

  it("reports a failed update instead of answering success", async () => {
    const { res, error } = await run(
      "authid_a",
      { current_password: "regi-a", new_password: "uj-jelszo" },
      { updateFails: true },
    )
    expect(error?.type).toBe(MedusaError.Types.UNEXPECTED_STATE)
    expect(res.body).toBeUndefined()
  })
})

describe("the attempt limit on the password change", () => {
  it("the sixth try in the window for one account is refused with 429, before the password is checked", async () => {
    const results: boolean[] = []
    for (let i = 0; i < 6; i++) {
      const call = request("authid_throttle", { current_password: "x", new_password: "uj-jelszo-1" })
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
      await POST({ ...call.req, } as never, res as never).catch(() => undefined)
      results.push(res.status.mock.calls.some(([code]) => code === 429))
    }
    expect(results).toEqual([false, false, false, false, false, true])
  })
})

describe("the body of the password change", () => {
  it("needs both passwords, non-empty, the new one at least ten characters (audit P1/8)", () => {
    expect(
      StoreChangePassword.safeParse({ current_password: "a", new_password: "uj-jelszo-1" })
        .success,
    ).toBe(true)
    expect(
      StoreChangePassword.safeParse({ current_password: "", new_password: "uj-jelszo-1" })
        .success,
    ).toBe(false)
    expect(
      StoreChangePassword.safeParse({ current_password: "a", new_password: "" })
        .success,
    ).toBe(false)
    expect(
      StoreChangePassword.safeParse({ current_password: "a", new_password: "kilenc123" })
        .success,
    ).toBe(false)
  })

  it("takes no email: the identity comes from the session", () => {
    expect(
      StoreChangePassword.safeParse({
        current_password: "a",
        new_password: "uj-jelszo-1",
        email: "b@example.hu",
      }).success,
    ).toBe(false)
  })

  it("is validated on this route", () => {
    // defineMiddlewares turns `method` into `methods`
    const route = middlewares.routes?.find(
      (r) =>
        r.matcher === "/store/customers/me/password" &&
        (r as { methods?: string[] }).methods?.includes("POST"),
    )
    expect(route?.middlewares).toHaveLength(1)
  })
})
