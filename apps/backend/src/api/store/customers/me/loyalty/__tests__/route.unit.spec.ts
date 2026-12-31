import { GET } from "../route"

/**
 * THE CUSTOMER'S OWN POINTS. What must fail: a guest reads a balance; the page is told the points can be used in the web shop while the
 * web shop's own gate, or the shared switch, is closed; the limits are not the stored ones.
 */
const run = async (opts: { actor?: string; rows?: { key: string; value: unknown }[] } = {}) => {
  const res: any = { statusCode: 200, body: undefined }
  res.status = (c: number) => ((res.statusCode = c), res)
  res.json = (b: unknown) => ((res.body = b), res)
  const asked: string[] = []
  const req: any = {
    auth_context: opts.actor === "" ? undefined : { actor_id: opts.actor ?? "cus_1" },
    validatedQuery: { limit: 10 },
    scope: {
      resolve: (key: string) =>
        key === "commerce_settings"
          ? { listCommerceSettings: async () => opts.rows ?? [] }
          : { balanceOf: async (id: string) => (asked.push(id), 640), listLoyaltyEntries: async () => [] },
    },
  }
  await GET(req, res)
  return { ...res, asked }
}

beforeEach(() => {
  process.env.LOYALTY_REDEMPTION_ENABLED = "true"
  process.env.LOYALTY_WEB_REDEMPTION = "true"
  for (const k of ["LOYALTY_POINT_VALUE_HUF", "LOYALTY_MIN_ORDER_HUF", "LOYALTY_MIN_POINTS"]) delete process.env[k]
})
afterAll(() => {
  delete process.env.LOYALTY_REDEMPTION_ENABLED
  delete process.env.LOYALTY_WEB_REDEMPTION
})

describe("GET /store/customers/me/loyalty", () => {
  it("answers the session's own balance, and the limits", async () => {
    const res = await run()
    expect(res.asked).toEqual(["cus_1"])
    expect(res.body).toMatchObject({ balance: 640, redemption: { enabled: true, min_points: 100, min_order: 30_000, point_value: 1 } })
  })

  it("a guest gets nothing", async () => {
    const res = await run({ actor: "" })
    expect([res.statusCode, res.asked]).toEqual([401, []])
  })

  it.each(["LOYALTY_WEB_REDEMPTION", "LOYALTY_REDEMPTION_ENABLED"])("%s off: the points are there, and cannot be used here", async (name) => {
    delete process.env[name]
    const res = await run()
    expect(res.body).toMatchObject({ balance: 640, redemption: { enabled: false } })
  })

  it("names the stored limits", async () => {
    const res = await run({ rows: [{ key: "loyalty_min_order_huf", value: "20000" }, { key: "loyalty_min_points", value: "500" }] })
    expect(res.body.redemption).toMatchObject({ min_order: 20_000, min_points: 500 })
  })
})
