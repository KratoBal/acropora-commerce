import { beforeEach, describe, expect, it, vi } from "vitest"

const m = vi.hoisted(() => ({
  fetch: vi.fn(),
  set: vi.fn(),
  updateTag: vi.fn(),
  headers: {} as Record<string, string>,
}))
vi.mock("@lib/config", () => ({ sdk: { client: { fetch: m.fetch } } }))
vi.mock("next/cache", () => ({ updateTag: m.updateTag }))
vi.mock("next/headers", () => ({ cookies: async () => ({ set: m.set }) }))
vi.mock("next/navigation", () => ({
  redirect: (cim: string) => {
    throw new Error(`→ ${cim}`)
  },
}))
vi.mock("./cookies", () => ({
  getAuthHeaders: async () => m.headers,
  getCacheTag: async (t: string) => `${t}-1`,
}))

import {
  emailMegerosites,
  emailMegerositesBelepes,
  emailMegerositesreVar,
  emailMegerositesUjra,
} from "./email-megerosites"

/*
  WHAT TURNS THIS RED: the band shown when the backend did not say `waiting`; a signed-out visitor asking the backend; the token sent to the sign-in
  in an address, or kept in a cookie a script can read; anything that is not a token kept or sent; the confirmation without the customer's own
  session; a failed one taken for a success, or its token thrown away; the outcomes of the resend mixed up.
*/
const TOKEN = `${"a".repeat(40)}.${"b".repeat(43)}`
const UT = "/store/customers/me/address-confirmation"
const urlap = (mezok: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(mezok)) f.set(k, v)
  return f
}
const hiba = (status?: number) => Object.assign(new Error("x"), { status })

beforeEach(() => {
  vi.resetAllMocks()
  m.headers = { authorization: "Bearer t" }
})

describe("the account's band", () => {
  it.each([
    [{ status: "waiting" }, true],
    [{ status: "confirmed" }, false],
    [{}, false],
  ])("%j: %s", async (valasz, var_) => {
    m.fetch.mockResolvedValue(valasz)
    expect(await emailMegerositesreVar()).toBe(var_)
    expect(m.fetch).toHaveBeenCalledWith(UT, {
      method: "GET",
      headers: m.headers,
      cache: "no-store",
    })
  })
  it("no answer: no band; signed out: not even asked", async () => {
    m.fetch.mockRejectedValue(hiba(500))
    expect(await emailMegerositesreVar()).toBe(false)
    m.fetch.mockClear()
    m.headers = {}
    expect(await emailMegerositesreVar()).toBe(false)
    expect(m.fetch).not.toHaveBeenCalled()
  })
})

describe("a new mail", () => {
  it("sent, already confirmed, too many, failed", async () => {
    m.fetch.mockResolvedValueOnce({ status: "sent" })
    expect(await emailMegerositesUjra()).toBe("sent")
    expect(m.fetch.mock.calls[0]).toEqual([
      `${UT}/resend`,
      { method: "POST", headers: m.headers },
    ])
    m.fetch.mockResolvedValueOnce({ status: "confirmed" })
    expect(await emailMegerositesUjra()).toBe("confirmed")
    m.fetch.mockRejectedValueOnce(hiba(429))
    expect(await emailMegerositesUjra()).toBe("too_many")
    m.fetch.mockRejectedValueOnce(hiba(503))
    expect(await emailMegerositesUjra()).toBe("failed")
  })
})

describe("the link opened signed out", () => {
  it("the token waits in a cookie no script reads, and the address carries only the way back", async () => {
    await expect(
      emailMegerositesBelepes(urlap({ kozeg: "en-hu", token: TOKEN })),
    ).rejects.toThrow("→ /en-hu/account?vissza=email")
    expect(m.set).toHaveBeenCalledWith(
      "_email_megerosites",
      TOKEN,
      expect.objectContaining({
        httpOnly: true,
        sameSite: "lax",
        maxAge: 3600,
      }),
    )
  })
  it("what is not a token is not kept, what is not a language goes home", async () => {
    await expect(
      emailMegerositesBelepes(urlap({ kozeg: "hu", token: "<x>" })),
    ).rejects.toThrow("→ /hu/account?vissza=email")
    await expect(
      emailMegerositesBelepes(urlap({ kozeg: "//x", token: TOKEN })),
    ).rejects.toThrow(/→ \/$/)
    expect(m.set).not.toHaveBeenCalled()
  })
})

describe("the confirmation", () => {
  it("goes with the customer's own session; then the waiting token is dropped and the account read again", async () => {
    m.fetch.mockResolvedValue({ status: "confirmed" })
    expect(await emailMegerosites(null, urlap({ token: TOKEN }))).toEqual({
      state: "success",
    })
    expect(m.fetch).toHaveBeenCalledWith(`${UT}/confirm`, {
      method: "POST",
      headers: m.headers,
      body: { token: TOKEN },
    })
    expect(m.set).toHaveBeenCalledWith("_email_megerosites", "", {
      maxAge: 0,
      path: "/",
    })
    expect(m.updateTag).toHaveBeenCalledWith("customers-1")
  })
  it.each([
    [400, "invalid"],
    [401, "sign_in"],
    [500, "failed"],
    [undefined, "failed"],
  ])("%s: %s, and the token waits on", async (status, error) => {
    m.fetch.mockRejectedValue(hiba(status))
    expect(await emailMegerosites(null, urlap({ token: TOKEN }))).toEqual({
      state: "error",
      error,
    })
    expect(m.set).not.toHaveBeenCalled()
  })
  it("what is not a token is not sent", async () => {
    expect(await emailMegerosites(null, urlap({ token: "x" }))).toEqual({
      state: "error",
      error: "invalid",
    })
    expect(m.fetch).not.toHaveBeenCalled()
  })
})
