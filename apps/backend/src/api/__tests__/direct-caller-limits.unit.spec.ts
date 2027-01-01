import { callerKeyOf } from "../caller-address"
import { CUSTOMER_DOOR_HEADER, CUSTOMER_DOOR_LABEL, DIRECT_CALLER_LIMITS, limitDirectCallers } from "../direct-caller-limits"
import { createRateLimiter } from "../store/newsletter-subscriptions/rate-limit"
import { signStorefrontCall } from "../storefront-call"

/*
  WHAT TURNS THIS RED: the storefront's own calls counted; a caller past its allowance let through, by the short or by the daily one; another
  caller refused for it; a sign-in that succeeded counted; a caller whose address says nothing counted together with everybody; a missing
  or a different secret refusing anybody, or going by without a line; an address in a line.
*/
const SECRET = "t".repeat(32)
const env = { STOREFRONT_REVALIDATE_SECRET: SECRET } as NodeJS.ProcessEnv
const NOW = 1_766_000_000_000

let now = NOW
beforeEach(() => {
  // the module says each line once in ten minutes: every test starts in a later hour
  now += 48 * 3_600_000
  jest.spyOn(Date, "now").mockImplementation(() => now)
})
afterEach(() => jest.restoreAllMocks())

const signature = (secret = SECRET) => signStorefrontCall(CUSTOMER_DOOR_LABEL, secret, Math.floor(now / 1000))
const limits = (short = 3, day = 100) => ({
  short: createRateLimiter({ max: short, windowMs: 15 * 60_000 }),
  day: createRateLimiter({ max: day, windowMs: 24 * 3_600_000 }),
})

const error = jest.fn()
beforeEach(() => error.mockClear())

/** One call; `answers`: the status the route gives behind the limit. */
const call = async (mw: ReturnType<typeof limitDirectCallers>, headers: Record<string, string>, answers = 401) => {
  let status = 0
  const finish: (() => void)[] = []
  const res = {
    statusCode: 0,
    status(code: number) {
      status = this.statusCode = code
      return this
    },
    json: () => undefined,
    once: (_event: string, run: () => void) => finish.push(run),
  }
  await mw({ headers, scope: { resolve: () => ({ error }) } } as never, res as never, () => {
    status = res.statusCode = answers
  })
  finish.forEach((run) => run())
  await new Promise((done) => setImmediate(done))
  return status
}
const from = (address: string) => ({ "x-real-ip": address })
const times = async (n: number, run: () => Promise<number>) => {
  const out: number[] = []
  for (let i = 0; i < n; i++) out.push(await run())
  return out
}

it("the storefront's recorded signature (its spec holds the same)", () => {
  expect(signStorefrontCall(CUSTOMER_DOOR_LABEL, SECRET, 1_766_000_000)).toBe("1766000000.abf567b2d3b5459b3aa47ae5ec462290a58d43d4996b68e3c5d05686a540252f")
  expect(CUSTOMER_DOOR_HEADER).toBe("x-acropora-customer-door")
})

it("the numbers", () => {
  expect(DIRECT_CALLER_LIMITS).toEqual({ short: { max: 30, windowMs: 900_000 }, day: { max: 100, windowMs: 86_400_000 } })
})

describe("the direct callers' allowance", () => {
  it("a caller past it is refused, another is not, and the storefront's signed call is never counted", async () => {
    const mw = limitDirectCallers(limits(), { givesBack: true }, env)
    expect(await times(5, () => call(mw, from("198.51.100.1")))).toEqual([401, 401, 401, 429, 429])
    expect(await call(mw, from("198.51.100.2"))).toBe(401)
    expect(await times(9, () => call(mw, { ...from("198.51.100.1"), [CUSTOMER_DOOR_HEADER]: signature() }))).toEqual(Array(9).fill(401))
    expect(error).not.toHaveBeenCalled()
  })

  it("the day's allowance holds a slow caller", async () => {
    const mw = limitDirectCallers(limits(3, 5), { givesBack: true }, env)
    const slow = async () => {
      now += 20 * 60_000
      return call(mw, from("198.51.100.1"))
    }
    expect(await times(7, slow)).toEqual([401, 401, 401, 401, 401, 429, 429])
    now += 24 * 3_600_000
    expect(await call(mw, from("198.51.100.1"))).toBe(401)
  })

  it("a sign-in that succeeds is not counted; a sign-up that succeeds is", async () => {
    const signIn = limitDirectCallers(limits(), { givesBack: true }, env)
    expect(await times(6, () => call(signIn, from("198.51.100.1"), 200))).toEqual(Array(6).fill(200))
    expect(await times(4, () => call(signIn, from("198.51.100.1")))).toEqual([401, 401, 401, 429])
    // nor in the day's allowance
    const byDay = limitDirectCallers(limits(100, 3), { givesBack: true }, env)
    expect(await times(6, () => call(byDay, from("198.51.100.1"), 200))).toEqual(Array(6).fill(200))
    expect(await times(4, () => call(byDay, from("198.51.100.1")))).toEqual([401, 401, 401, 429])
    const signUp = limitDirectCallers(limits(), { givesBack: false }, env)
    expect(await times(4, () => call(signUp, from("198.51.100.1"), 200))).toEqual([200, 200, 200, 429])
  })

  it.each([
    ["no address", {}],
    ["the proxy's own network", from("172.18.0.1")],
  ])("%s: not counted, and one line in ten minutes says so, without the address", async (_name, headers) => {
    const mw = limitDirectCallers(limits(1), { givesBack: true }, env)
    expect(await times(4, () => call(mw, headers as Record<string, string>))).toEqual(Array(4).fill(401))
    expect(error).toHaveBeenCalledTimes(1)
    expect(error.mock.calls[0][0]).toMatch(/cannot be counted/)
    expect(error.mock.calls[0][0]).not.toContain("172.18")
    now += 10 * 60_000
    await call(mw, headers as Record<string, string>)
    expect(error).toHaveBeenCalledTimes(2)
  })
})

describe("a mistake in the secret shows at once", () => {
  it("without the secret nobody is counted, and one line says so", async () => {
    const mw = limitDirectCallers(limits(1), { givesBack: true }, {})
    expect(await times(4, () => call(mw, from("198.51.100.1")))).toEqual(Array(4).fill(401))
    expect(error).toHaveBeenCalledTimes(1)
    expect(error.mock.calls[0][0]).toMatch(/STOREFRONT_REVALIDATE_SECRET is not set/)
  })

  it("a signature made with another secret is counted as a direct call, and the FIRST one is said", async () => {
    const mw = limitDirectCallers(limits(1), { givesBack: true }, env)
    const other = () => call(mw, { ...from("198.51.100.1"), [CUSTOMER_DOOR_HEADER]: signature("x".repeat(32)) })
    expect(await other()).toBe(401)
    expect(error).toHaveBeenCalledTimes(1)
    expect(error.mock.calls[0][0]).toMatch(/does not match/)
    expect(error.mock.calls[0][0]).not.toContain("198.51.100.1")
    expect(await other()).toBe(429)
    expect(error).toHaveBeenCalledTimes(1)
  })
})

/** The storefront's `latogato-cim.spec.ts` holds the same table. */
describe("the caller's key", () => {
  it.each([
    ["198.51.100.7", "198.51.100.7"],
    [" 198.51.100.7 ", "198.51.100.7"],
    ["::ffff:198.51.100.7", "198.51.100.7"],
    ["::ffff:c633:6407", "198.51.100.7"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"],
    ["2001:DB8:1:2:ffff::1", "2001:db8:1:2::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["2001:db8:1:3::1", "2001:db8:1:3::/64"],
    ["10.1.2.3", null],
    ["100.64.0.1", null],
    ["127.0.0.1", null],
    ["172.18.0.1", null],
    ["172.32.0.1", "172.32.0.1"],
    ["192.168.1.1", null],
    ["::ffff:172.18.0.1", null],
    ["::1", null],
    ["::", null],
    ["fd00::1", null],
    ["fe80::1", null],
    ["fe80::1%eth0", null],
    ["not an address", null],
    ["198.51.100.7, 10.0.0.1", null],
    ["", null],
    [undefined, null],
  ])("%s: %s", (value, key) => expect(callerKeyOf(value)).toBe(key))
})
