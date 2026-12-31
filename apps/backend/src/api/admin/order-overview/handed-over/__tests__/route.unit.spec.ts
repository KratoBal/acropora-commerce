import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { GET } from "../route"

function run(query: Record<string, unknown>, rows: unknown[]) {
  const asked: unknown[][] = []
  const sent: unknown[] = []
  const scope = {
    resolve: (key: string) => {
      if (key !== ContainerRegistrationKeys.PG_CONNECTION) throw new Error(`unexpected ${key}`)
      return { raw: async (_sql: string, bindings: unknown[]) => (asked.push(bindings), { rows }) }
    },
  }
  return { promise: GET({ query, scope } as never, { json: (body: unknown) => void sent.push(body) } as never), asked, sent }
}

describe("GET /admin/order-overview/handed-over", () => {
  it("answers with the id and the status, and the count of all of them", async () => {
    const { promise, asked, sent } = run({ limit: "2", offset: "4" }, [
      { id: "order_2", status: "closed", count: 9 },
      { id: "order_1", status: "out_for_delivery", count: 9 },
    ])
    await promise
    expect(asked).toEqual([[2, 4]])
    expect(sent).toEqual([{ orders: [{ id: "order_2", status: "closed" }, { id: "order_1", status: "out_for_delivery" }], count: 9, limit: 2, offset: 4 }])
  })

  it("none of them is an empty list, a thousand asked unless told otherwise", async () => {
    const { promise, asked, sent } = run({}, [])
    await promise
    expect(asked).toEqual([[1000, 0]])
    expect(sent).toEqual([{ orders: [], count: 0, limit: 1000, offset: 0 }])
  })

  it("a malformed query is refused, not read as the defaults", async () => {
    for (const query of [{ limit: "0" }, { limit: "5001" }, { offset: "-1" }, { status: "closed" }]) {
      const { promise, sent, asked } = run(query, [])
      await expect(promise).rejects.toMatchObject({ type: MedusaError.Types.INVALID_DATA })
      expect([sent, asked]).toEqual([[], []])
    }
  })
})
