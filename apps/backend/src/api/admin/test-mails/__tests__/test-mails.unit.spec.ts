import { GET as getOne } from "../[id]/route"
import { GET as list } from "../route"
import { AdminGetTestMailsParams } from "../validators"
import middlewares from "../../../middlewares"

/*
  THE TEST SHOP'S COLLECTED MAILS, READ BY AN ADMIN (acrobot 76657, task teszt-levelgyujto-commerce). WHAT TURNS THIS RED: an answer
  on the production shop or on a shop that does not collect (404, and the collector is not even resolved); a body in the list; a
  plain recipient in either answer; a limit outside 1..200 accepted; the list route without its query validator.
*/
const ROW = {
  id: "tmail_1",
  created_at: "2026-12-18T11:00:00.000Z",
  template: "order-placed",
  trigger_type: "order-placed",
  resource_type: "order",
  resource_id: "order_1",
  to: "vevo.valaki@example.hu",
  subject: "Rendelés visszaigazolás",
}

const call = async (
  handler: (req: never, res: never) => Promise<void>,
  env: NodeJS.ProcessEnv,
  req: Record<string, unknown> = {}
) => {
  const asked: Array<[Record<string, unknown>, Record<string, unknown>]> = []
  const resolved: string[] = []
  const collector = {
    listAndCountTestMails: async (filters: Record<string, unknown>, config: Record<string, unknown>) => (asked.push([filters, config]), [[ROW], 1]),
    listTestMails: async (filters: Record<string, unknown>, config: Record<string, unknown>) =>
      (asked.push([filters, config]), filters.id === "tmail_1" ? [{ ...ROW, text: "Szöveg", html: "<p>Szöveg</p>" }] : []),
  }
  let body: unknown
  const previous = { ...process.env }
  process.env = { ...env }
  try {
    await handler(
      { scope: { resolve: (key: string) => (resolved.push(key), collector) }, validatedQuery: { limit: 50, offset: 0 }, params: {}, ...req } as never,
      { json: (b: unknown) => void (body = b) } as never
    )
  } finally {
    process.env = previous
  }
  return { body, asked, resolved }
}

describe("/admin/test-mails", () => {
  it.each([{ ACROPORA_SHOP_ENV: "production" }, { ACROPORA_SHOP_ENV: "production", ACROPORA_WEBSHOP_MAIL_SINK: "collect" }, { ACROPORA_WEBSHOP_MAIL_SINK: "redirect" }])(
    "answers 404 where nothing is collected, without resolving the collector (%j)",
    async (env) => {
      for (const handler of [list, getOne]) {
        const resolved: string[] = []
        const previous = { ...process.env }
        process.env = { ...env }
        try {
          await expect(
            handler({ scope: { resolve: (k: string) => void resolved.push(k) }, validatedQuery: { limit: 50, offset: 0 }, params: { id: "tmail_1" } } as never, {} as never)
          ).rejects.toMatchObject({ type: "not_found" })
        } finally {
          process.env = previous
        }
        expect(resolved).toEqual([])
      }
    }
  )

  it("the list: no body, the recipient masked, newest first, the filters passed on", async () => {
    const { body, asked } = await call(list, {}, { validatedQuery: { limit: 20, offset: 40, since: "2026-12-18T00:00:00Z", template: "order-placed" } })
    expect(body).toEqual({ items: [{ ...ROW, to: "v***@example.hu" }], count: 1 })
    expect(JSON.stringify(body)).not.toContain("vevo.valaki")
    const [filters, config] = asked[0]
    expect(filters).toEqual({ created_at: { $gte: new Date("2026-12-18T00:00:00Z") }, template: "order-placed" })
    expect(config).toMatchObject({ order: { created_at: "DESC", id: "DESC" }, take: 20, skip: 40 })
    expect(config.select).not.toContain("text")
    expect(config.select).not.toContain("html")
  })

  it("one mail: with its body, the recipient masked; an unknown id is 404", async () => {
    const { body } = await call(getOne, {}, { params: { id: "tmail_1" } })
    expect(body).toEqual({ test_mail: { ...ROW, to: "v***@example.hu", text: "Szöveg", html: "<p>Szöveg</p>" } })
    await expect(call(getOne, {}, { params: { id: "nincs" } })).rejects.toMatchObject({ type: "not_found" })
  })

  it("limit 1..200, offset from 0, since an ISO time; the list route validates it", () => {
    expect(AdminGetTestMailsParams.parse({})).toEqual({ limit: 50, offset: 0 })
    for (const bad of [{ limit: "0" }, { limit: "201" }, { offset: "-1" }, { since: "tegnap" }, { extra: "x" }])
      expect(AdminGetTestMailsParams.safeParse(bad).success).toBe(false)
    const route = (middlewares.routes ?? []).find((r) => r.matcher === "/admin/test-mails")
    // defineMiddlewares keeps the method as `methods`
    expect((route as { methods?: string[] } | undefined)?.methods).toEqual(["GET"])
    expect(route?.middlewares).toHaveLength(1)
  })
})
