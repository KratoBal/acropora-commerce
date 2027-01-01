import { unasImportedResetFor, unasImportedSignUpFor, unasLazySignInFor } from "../unas-lazy-password"

/*
  WHAT TURNS THIS RED: the sign-in middleware answering for the stock route, or stopping it when its own step fails; the address not
  handed on lower-cased for an imported customer; a sign-up with an imported address, or for an account without a password, not refused (409 with the sentence); the
  forgotten-password door not preparing the placeholder, or stopping the stock route on a failure. Everything is made up.
*/
const res = () => {
  const r = { statusCode: 0, body: undefined as unknown, status: (c: number) => ((r.statusCode = c), r), json: (b: unknown) => ((r.body = b), r) }
  return r
}
const deps = (o: { imported?: boolean; fail?: boolean; own?: { confirmed: boolean } } = {}) => ({
  importedCustomer: async () => {
    if (o.fail) throw new Error("db down")
    return o.imported === false ? null : { id: "cus_1", unas_username: "anna@example.test", blocked: false, metadata: {} }
  },
  ownAccount: async () => (o.own ? { id: "cus_9", ...o.own } : null),
  passwordIdentity: async () => null,
  checkUnas: async () => true,
  createIdentity: jest.fn(async () => undefined),
  replacePlaceholder: async () => undefined,
  deleteIdentity: async () => undefined,
  markTransferred: async () => undefined,
})
const req = (body: Record<string, unknown>) => ({ body, scope: { resolve: () => ({ warn: () => undefined }) } }) as never

describe("the three doors", () => {
  it("sign-in: transfers, hands the address on lower-cased, and always calls the stock route, never answers itself", async () => {
    const d = deps()
    const r = req({ email: "Anna@Example.test", password: "regi" })
    const next = jest.fn()
    const out = res()
    await unasLazySignInFor(() => d as never, { ACROPORA_UNAS_LAZY_PASSWORD: "on" } as never)(r, out as never, next)
    expect([next.mock.calls.length, out.statusCode, (r as { body: { email: string } }).body.email]).toEqual([1, 0, "anna@example.test"])
    expect(d.createIdentity).toHaveBeenCalledWith("anna@example.test", "regi", "cus_1", false)
    const failing = jest.fn()
    await unasLazySignInFor(() => deps({ fail: true }) as never, { ACROPORA_UNAS_LAZY_PASSWORD: "on" } as never)(req({ email: "a@example.test", password: "x" }), res() as never, failing)
    expect(failing).toHaveBeenCalledTimes(1)
  })

  it("sign-up: an imported address gets 409 with the sentence; another goes on", async () => {
    const out = res()
    const next = jest.fn()
    await unasImportedSignUpFor(() => deps() as never)(req({ email: "anna@example.test", password: "x" }), out as never, next)
    expect([out.statusCode, (out.body as { message: string }).message, next.mock.calls.length]).toEqual([409, expect.stringContaining("régi webáruházunkból"), 0])
    const next2 = jest.fn()
    await unasImportedSignUpFor(() => deps({ imported: false }) as never)(req({ email: "uj@example.test" }), res() as never, next2)
    expect(next2).toHaveBeenCalledTimes(1)

    // the check cannot answer: 503, the sign-up does not go on unchecked
    const out3 = res()
    const next3 = jest.fn()
    await unasImportedSignUpFor(() => deps({ fail: true }) as never)(req({ email: "a@example.test" }), out3 as never, next3)
    expect([out3.statusCode, next3.mock.calls.length]).toEqual([503, 0])
  })

  it.each([true, false])("sign-up: an account without a password gets 409 with the words the storefront knows; nothing is made (confirmed: %s)", async (confirmed) => {
    const d = deps({ imported: false, own: { confirmed } })
    const [out, next] = [res(), jest.fn()]
    await unasImportedSignUpFor(() => d as never)(req({ email: "Anna@example.test" }), out as never, next)
    expect([out.statusCode, (out.body as { message: string }).message, next.mock.calls.length]).toEqual([409, "An account with this email already exists", 0])
    expect(d.createIdentity).not.toHaveBeenCalled()
  })

  it("sign-up: the old password is named only while the transfer is switched on", async () => {
    const sentence = async (env: Record<string, string>) => {
      const out = res()
      await unasImportedSignUpFor(() => deps() as never, env as never)(req({ email: "anna@example.test" }), out as never, jest.fn())
      return (out.body as { message: string }).message
    }
    expect(await sentence({ ACROPORA_UNAS_LAZY_PASSWORD: "on" })).toContain("régi jelszavaddal")
    const off = await sentence({})
    expect(off).not.toContain("régi jelszavaddal")
    expect(off).toContain("Elfelejtett jelszó")
  })

  it("forgotten password: the placeholder first, then the stock route; a failure still goes on", async () => {
    const d = deps()
    const next = jest.fn()
    await unasImportedResetFor(() => d as never)(req({ identifier: "Anna@Example.test" }), res() as never, next)
    expect(d.createIdentity).toHaveBeenCalledWith("anna@example.test", expect.any(String), "cus_1", true)
    expect(next).toHaveBeenCalledTimes(1)
    const next2 = jest.fn()
    await unasImportedResetFor(() => deps({ fail: true }) as never)(req({ identifier: "a@example.test" }), res() as never, next2)
    expect(next2).toHaveBeenCalledTimes(1)
  })
})
