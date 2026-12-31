import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { ORDER_BUSINESS_STATUS_MODULE } from "../../../../modules/order-business-status"
import { GET } from "../route"

/**
 * THE OS LIST: ONE PAGE, NEWEST FIRST, WITH PLAIN NUMBERS. What must fail: the
 * page asked without the newest-first order or with other bounds than the
 * query's, money handed on as Medusa's big-number object instead of a number,
 * a page order's status missing, or a malformed query read as defaults.
 */
const money = (value: number) => ({ valueOf: () => value, toJSON: () => ({ value: String(value) }) })

function run(query: Record<string, unknown>, current?: { ids: string[]; count: number }) {
  const graphCalls: any[] = []
  const sent: any[] = []
  const asked: unknown[][] = []
  const req = {
    query,
    scope: {
      resolve: (key: string) => {
        if (key === ContainerRegistrationKeys.QUERY)
          return {
            graph: async (args: any) => {
              graphCalls.push(args)
              if (args.pagination && !Array.isArray(args.filters?.id))
                return {
                  data: [
                    {
                      id: "order_1",
                      customer_id: "cus_1",
                      display_id: 38,
                      created_at: new Date("2026-10-05T10:00:00Z"),
                      total: money(26390),
                      email: "emese@example.hu",
                      currency_code: "huf",
                      payment_collections: [
                        {
                          status: "authorized",
                          amount: money(26390),
                          captured_amount: money(0),
                          refunded_amount: money(0),
                          payments: [{ provider_id: "pp_stripe_stripe" }],
                        },
                      ],
                    },
                  ],
                  metadata: { count: 7 },
                }
              // asked by ids, it answers in its own order
              const ids = Array.isArray(args.filters?.id) ? [...args.filters.id].sort() : ["order_1"]
              return { data: ids.map((id: string) => ({ id, customer_id: "cus_1", display_id: 38, created_at: new Date(), total: money(26390), email: "x" })) }
            },
          }
        if (key === ORDER_BUSINESS_STATUS_MODULE)
          return {
            listOrderBusinessStatusModels: async () => [{ order_id: "order_1", status: "stocking" }],
            listOrderBusinessStatusHistories: async () => [
              { order_id: "order_1", to_status: "stocking", created_at: new Date("2026-10-05T11:00:00Z") },
            ],
          }
        if (key === ContainerRegistrationKeys.PG_CONNECTION && current)
          return {
            raw: async (_sql: string, bindings: unknown[]) => {
              asked.push(bindings)
              return { rows: [current] }
            },
          }
        throw new Error(`unexpected ${key}`)
      },
    },
  }
  const res = { json: (body: unknown) => void sent.push(body) }
  return { promise: GET(req as never, res as never), graphCalls, sent, asked }
}

describe("GET /admin/order-overview", () => {
  it("asks one page newest first and answers with plain numbers and the status", async () => {
    const { promise, graphCalls, sent } = run({ limit: "20", offset: "40" })
    await promise
    expect(graphCalls[0].pagination).toEqual({ skip: 40, take: 20, order: { created_at: "DESC" } })
    const page = sent[0]
    expect([page.count, page.offset, page.limit]).toEqual([7, 40, 20])
    const [row] = page.orders
    expect([row.total, row.payment]).toEqual([
      26390,
      {
        provider_id: "pp_stripe_stripe",
        status: "authorized",
        amount: 26390,
        captured_amount: 0,
        refunded_amount: 0,
        // the fixture's payment has no creation time: no hold to expire
        hold_expires_at: null,
      },
    ])
    expect(row.business_status.code).toBe("stocking")
  })

  it("asked for one order, reads that order only; without it no filter goes", async () => {
    const one = run({ order_id: "order_1", limit: "1" })
    await one.promise
    expect(one.graphCalls[0].filters).toEqual({ id: "order_1" })
    expect(one.sent[0].orders[0].id).toBe("order_1")
    const all = run({})
    await all.promise
    expect(all.graphCalls[0]).not.toHaveProperty("filters")
  })

  it("asked for the current ones, reads those orders only, in the order they were found; the count is theirs", async () => {
    const { promise, graphCalls, sent, asked } = run({ view: "current", limit: "3", offset: "6" }, { ids: ["order_3", "order_1", "order_2"], count: 27 })
    await promise
    expect(asked).toEqual([["acropora_transfer_refund", "pp_acropora_transfer", 3, 6]])
    expect(graphCalls[0].filters).toEqual({ id: ["order_3", "order_1", "order_2"] })
    expect(graphCalls[0].pagination).toEqual({ skip: 0, take: 3 })
    expect(sent[0].orders.map((row: any) => row.id)).toEqual(["order_3", "order_1", "order_2"])
    expect([sent[0].count, sent[0].offset, sent[0].limit]).toEqual([27, 6, 3])
  })

  it("asked for several by id, reads those only, in the order asked for", async () => {
    const { promise, graphCalls, sent, asked } = run({ order_ids: "order_3,order_1", limit: "50" })
    await promise
    expect(asked).toEqual([])
    expect(graphCalls[0].filters).toEqual({ id: ["order_3", "order_1"] })
    expect(sent[0].orders.map((row: any) => row.id)).toEqual(["order_3", "order_1"])
    expect(sent[0].count).toBe(2)
  })

  it("with none of them, answers an empty page and does not read every order instead", async () => {
    const { promise, graphCalls, sent } = run({ view: "current" }, { ids: [], count: 0 })
    await promise
    expect(sent[0]).toMatchObject({ orders: [], count: 0 })
    expect(graphCalls).toEqual([])
  })

  it("a malformed query is refused, not read as the defaults", async () => {
    for (const query of [{ limit: "0" }, { limit: "500" }, { offset: "-1" }, { status: "x" }, { order_id: "cus_1" }, { order_id: "" }, { view: "open" }, { view: "current", order_id: "order_1" }, { order_ids: "" }, { order_ids: "order_1,cus_1" }, { order_ids: "order_1", view: "current" }, { order_ids: "order_1", order_id: "order_1" }, { order_ids: Array.from({ length: 101 }, (_, i) => `order_${i}`).join(",") }]) {
      const { promise, sent } = run(query)
      await expect(promise).rejects.toMatchObject({ type: MedusaError.Types.INVALID_DATA })
      expect(sent).toEqual([])
    }
  })
})
