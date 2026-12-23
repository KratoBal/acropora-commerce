import { GET } from "../route"

/**
 * THE REDIRECT STATE FROM OUTSIDE (acrobot 78745). The opening-day check goes on only on `off` from a production shop with the mail on. WHAT
 * TURNS IT RED: a standing redirect reported as off; an empty, blank or missing value reported as on; an unreadable value reported as off; a
 * test shop reported as production, or a shop that cannot send (switch off, a key missing) as mail on; an address, a key or a piece of one in
 * the body; an answer a cache may keep; a start time that is not this process's (the reader takes an old container for the new one).
 */
const REDIRECT = "ACROPORA_WEBSHOP_MAIL_REDIRECT_TO"

const call = async () => {
  let body: unknown
  const headers: Record<string, string> = {}
  await GET({} as any, { json: (b: unknown) => (body = b), setHeader: (k: string, v: string) => (headers[k] = v) } as any)
  return { body, headers }
}

const answer = (state: string, addresses: number, production = false, mailOn = false) => ({
  status: "ok",
  mail_redirect: { state, addresses },
  production_shop: production,
  mail_on: mailOn,
  started_at: expect.any(String),
})

const KEYS = ["GMAIL_WEBSHOP_CLIENT_ID", "GMAIL_WEBSHOP_CLIENT_SECRET", "GMAIL_WEBSHOP_REFRESH_TOKEN"]
const TOUCHED = [REDIRECT, "ACROPORA_SHOP_ENV", "ACROPORA_WEBSHOP_MAIL", ...KEYS]
const before = Object.fromEntries(TOUCHED.map((name) => [name, process.env[name]]))
const clear = () => TOUCHED.forEach((name) => delete process.env[name])
beforeEach(clear)
afterAll(() => {
  clear()
  for (const [name, value] of Object.entries(before)) if (value !== undefined) process.env[name] = value
})

describe("GET /health/mail-redirect", () => {
  it.each([
    ["set", "proba@example.test", answer("on", 1)],
    ["set with spaces around it", "  proba@example.test  ", answer("on", 1)],
    ["empty", "", answer("off", 0)],
    ["blank", "   ", answer("off", 0)],
    ["missing", undefined, answer("off", 0)],
    ["two addresses", "proba@example.test, masik@example.test", answer("invalid", 2)],
    ["not an address", "nem-cim", answer("invalid", 1)],
  ])("%s", async (_label, value, expected) => {
    if (value !== undefined) process.env[REDIRECT] = value
    const { body, headers } = await call()
    expect(body).toEqual(expected)
    expect(JSON.stringify(body)).not.toMatch(/example|proba|masik|nem-cim|@/)
    expect(headers).toEqual({ "Cache-Control": "no-store" })
  })

  const opened = () => {
    process.env.ACROPORA_SHOP_ENV = "production"
    process.env.ACROPORA_WEBSHOP_MAIL = "on"
    for (const key of KEYS) process.env[key] = `titok-${key}`
  }

  it("started_at is when this process started, not when it was asked", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-12-24T10:00:00.000Z"))
    const uptime = jest.spyOn(process, "uptime").mockReturnValue(90)
    try {
      expect((await call()).body).toMatchObject({ started_at: "2026-12-24T09:58:30.000Z" })
    } finally {
      uptime.mockRestore()
      jest.useRealTimers()
    }
  })

  it("the opened shop: no redirect, production, mail on, and no key in the body", async () => {
    opened()
    const { body } = await call()
    expect(body).toEqual(answer("off", 0, true, true))
    expect(JSON.stringify(body)).not.toMatch(/titok/)
  })

  it.each([
    ["no production mark", "ACROPORA_SHOP_ENV", undefined, answer("off", 0, false, true)],
    ["another mark", "ACROPORA_SHOP_ENV", "staging", answer("off", 0, false, true)],
    ["the switch off", "ACROPORA_WEBSHOP_MAIL", "off", answer("off", 0, true, false)],
    ["a Gmail key missing", "GMAIL_WEBSHOP_REFRESH_TOKEN", " ", answer("off", 0, true, false)],
  ])("opened but %s", async (_label, name, value, expected) => {
    opened()
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
    expect((await call()).body).toEqual(expected)
  })
})
