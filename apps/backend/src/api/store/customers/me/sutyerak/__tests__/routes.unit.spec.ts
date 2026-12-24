import { GET as one } from "../[id]/route"
import { GET as list } from "../route"

/** The customer's own earlier conversations. RED IF the customer comes from anywhere but the session, or a missing one is anything but a 404. The statements: `modules/sutyerak-conversation/__tests__`. */
const read = async (route: typeof one, rows: unknown[], params = {}) => {
  const bindings: unknown[][] = []
  const res = { code: 200, body: undefined as unknown, setHeader: jest.fn(), status: (code: number) => ((res.code = code), res), json: (body: unknown) => void (res.body = body) }
  await route(
    {
      auth_context: { actor_id: "cus_1" },
      params,
      query: { customer_id: "cus_2" },
      scope: { resolve: () => ({ raw: async (_sql: string, values: unknown[]) => (bindings.push(values), { rows }) }) },
    } as never,
    res as never
  )
  expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store")
  return { code: res.code, body: res.body, bindings: bindings.flat() }
}

it("lists the session's customer's conversations", async () => {
  const { body, bindings } = await read(list, [{ id: "sutcon_1", title: "Szia", last_at: "2026-12-24 17:00:00+01" }])
  expect(body).toEqual({ conversations: [{ id: "sutcon_1", title: "Szia", last_at: "2026-12-24T16:00:00.000Z" }] })
  expect(bindings).toContain("cus_1")
  expect(bindings).not.toContain("cus_2")
})

it("opens one of them, and another customer's is a 404", async () => {
  const turns = [{ question: "Szia", answer: "Szia!", at: "2026-12-24T16:00:00.000Z" }]
  expect(await read(one, [{ turns }], { id: "sutcon_1" })).toEqual({ code: 200, body: { turns }, bindings: ["sutcon_1", "cus_1"] })
  expect((await read(one, [], { id: "sutcon_9" })).code).toBe(404)
})
