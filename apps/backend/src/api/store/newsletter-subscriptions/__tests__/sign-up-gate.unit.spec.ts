import { createRateLimiter } from "../rate-limit"
import { SIGN_UP_HEADER, signSignUp, signUpRefusal } from "../sign-up-gate"

/*
  WHAT TURNS THIS RED: a sign-up taken without the storefront's signature, with an old, altered or foreign one; the storefront's own value no longer
  matching this one (the two apps cannot import each other); one address signed up without end; the count of all sign-ups refusing
  one again; that many going by without a line in the log, or a line with an address in it; a backend without the secret taking any number.
*/
const SECRET = "t".repeat(32)
const NOW = 1_766_000_000_000
const VALUE = "1766000000.dfe23c828064144fb622ba6dde701b43c91e54c5e7dcff67fc32df6fc8c01b45"
const env = { STOREFRONT_REVALIDATE_SECRET: SECRET } as NodeJS.ProcessEnv
const limits = (perAddress = 100, overall = 100) => ({
  perAddress: createRateLimiter({ max: perAddress, windowMs: 60_000 }),
  overall: createRateLimiter({ max: overall, windowMs: 60_000 }),
})
const ask = (header: string | undefined, limiters = limits(), email = "a@pelda.hu", now = NOW, e = env) =>
  signUpRefusal({ headers: header === undefined ? {} : { [SIGN_UP_HEADER]: header }, email, what: "newsletter" }, limiters, e, now)

let warn: jest.SpyInstance
beforeEach(() => (warn = jest.spyOn(console, "warn").mockImplementation(() => undefined)))
afterEach(() => warn.mockRestore())

describe("the storefront's signature", () => {
  it("the recorded value (the storefront's spec holds the same) is taken, five minutes either way", async () => {
    expect(signSignUp(SECRET, 1_766_000_000)).toBe(VALUE)
    for (const minutes of [0, 5, -5]) expect(await ask(VALUE, limits(), "a@pelda.hu", NOW + minutes * 60_000)).toBeNull()
    for (const minutes of [5.1, -5.1]) expect(await ask(VALUE, limits(), "a@pelda.hu", NOW + minutes * 60_000)).toMatchObject({ status: 403 })
  })

  it.each([
    ["none", undefined],
    ["empty", ""],
    ["another secret's", signSignUp("x".repeat(32), 1_766_000_000)],
    ["another second under the same signature", VALUE.replace("1766000000", "1766000001")],
    ["a shorter one", VALUE.slice(0, -1)],
    ["no signature", "1766000000"],
    ["not a number", `x.${VALUE.split(".")[1]}`],
  ])("%s: 403, and nothing is counted", async (_name, header) => {
    const limiters = limits(1, 1)
    expect(await ask(header, limiters)).toMatchObject({ status: 403 })
    expect(await ask(VALUE, limiters)).toBeNull()
  })
})

describe("the limits", () => {
  it("an address has its own", async () => {
    const limiters = limits(1)
    expect(await ask(VALUE, limiters)).toBeNull()
    expect(await ask(VALUE, limiters)).toMatchObject({ status: 429 })
    expect(await ask(VALUE, limiters, "b@pelda.hu")).toBeNull()
  })

  it("many sign-ups together are not refused: one line in ten minutes, without an address", async () => {
    const limiters = limits(100, 1)
    for (const email of ["a@pelda.hu", "b@pelda.hu", "c@pelda.hu"]) expect(await ask(VALUE, limiters, email)).toBeNull()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toMatch(/^\[newsletter\] unusually many sign-ups/)
    expect(warn.mock.calls[0][0]).not.toContain("@")
    // the other sign-up has a line of its own
    await signUpRefusal({ headers: { [SIGN_UP_HEADER]: VALUE }, email: "d@pelda.hu", what: "stock-alert" }, limiters, env, NOW)
    expect(warn).toHaveBeenCalledTimes(2)
  })

  it("without the secret nobody can be told apart: no signature is asked for, and the count refuses", async () => {
    const limiters = limits(100, 1)
    expect(await ask(undefined, limiters, "a@pelda.hu", NOW, {})).toBeNull()
    expect(await ask(undefined, limiters, "b@pelda.hu", NOW, {})).toMatchObject({ status: 429 })
  })
})
