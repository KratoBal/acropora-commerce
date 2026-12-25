import { MedusaError } from "@medusajs/framework/utils"

import { cancelledBeforeDispatch, cancelledBeforeDispatchOf } from "../order-dispatch"

/*
  WHAT TURNS THIS RED (card 89160116). A right withheld from a customer who has the goods: a called-off order whose parcel
  was shipped, delivered, numbered or on its way once, answered as never dispatched. A live order answered as called off. An
  order the shop could not read refused (in doubt the buttons stay). Goods still waiting in the store counted as handed over.
*/
const off = { id: "order_1", status: "canceled" }
const tracking = { acropora_tracking_carrier: "gls", acropora_tracking_number: "123" }

describe("cancelledBeforeDispatch", () => {
  it("is true for a cancelled order, and for one closed as unsuccessful, that never left the shop", () => {
    expect(cancelledBeforeDispatch(off, null, [])).toBe(true)
    expect(cancelledBeforeDispatch({ id: "o", status: "pending" }, "closed_unsuccessfully", ["confirmed", "stocking"])).toBe(true)
    // packed (a fulfillment stands) or waiting in the store: the customer has nothing yet
    expect(cancelledBeforeDispatch({ ...off, fulfillments: [{ shipped_at: null, delivered_at: null }, null] }, null, [])).toBe(true)
    expect(cancelledBeforeDispatch(off, "closed_unsuccessfully", ["ready_for_pickup"])).toBe(true)
  })

  it("is false for an order that is not called off", () => {
    for (const business of [null, "pending_processing", "out_for_delivery", "closed"])
      expect(cancelledBeforeDispatch({ id: "o", status: "pending" }, business, [])).toBe(false)
  })

  it.each([
    ["the order is completed in Medusa", { id: "o", status: "completed" }, []],
    ["a shipped fulfillment", { ...off, fulfillments: [{ shipped_at: "2026-12-20" }] }, []],
    ["a delivered fulfillment", { ...off, fulfillments: [null, { delivered_at: "2026-12-20" }] }, []],
    ["a parcel number", { ...off, metadata: tracking }, []],
    ["the status Kiszállítás once", off, ["confirmed", "out_for_delivery", "closed_unsuccessfully"]],
    ["the status Megrendelés lezárva once", off, ["ready_for_pickup", "closed"]],
  ])("is false with %s alone", (_name, order, history) => {
    expect(cancelledBeforeDispatch(order as never, "closed_unsuccessfully", history as string[])).toBe(false)
  })
})

describe("cancelledBeforeDispatchOf", () => {
  const run = async (over: { orders?: unknown[]; business?: () => unknown; graph?: () => unknown } = {}) => {
    const warn = jest.fn()
    const graph = jest.fn(async () => (over.graph ? over.graph() : { data: over.orders ?? [off] }))
    const container = {
      resolve: (key: string) =>
        key === "query"
          ? { graph }
          : key === "logger"
            ? { warn }
            : {
                retrieveOrderBusinessStatusForOrder: async () =>
                  over.business
                    ? over.business()
                    : { status: { status: "closed_unsuccessfully" }, history: [{ to_status: "confirmed" }] },
              },
    }
    return { answer: await cancelledBeforeDispatchOf(container as never, "order_1"), warn, graph }
  }

  it("reads the asked order with the fields the rule needs", async () => {
    const { answer, graph } = await run()
    expect(answer).toBe(true)
    expect(graph).toHaveBeenCalledWith({
      entity: "order",
      filters: { id: "order_1" },
      fields: ["id", "status", "metadata", "fulfillments.shipped_at", "fulfillments.delivered_at"],
    })
  })

  it("reads the history: a delivery that went out once keeps the buttons", async () => {
    const business = () => ({ status: { status: "closed_unsuccessfully" }, history: [{ to_status: "out_for_delivery" }] })
    expect((await run({ business })).answer).toBe(false)
  })

  it("an order without a business status yet is decided by the order alone", async () => {
    const business = () => {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "none")
    }
    const { answer, warn } = await run({ business })
    expect(answer).toBe(true)
    expect(warn).not.toHaveBeenCalled()
  })

  it("in doubt it is false, with a warning: the order or its history cannot be read", async () => {
    const down = () => {
      throw new Error("db")
    }
    for (const over of [{ graph: down }, { business: down }]) {
      const { answer, warn } = await run(over)
      expect(answer).toBe(false)
      expect(warn).toHaveBeenCalledTimes(1)
    }
    expect((await run({ orders: [] })).answer).toBe(false)
    expect((await run({ orders: [{ ...off, id: "order_2" }] })).answer).toBe(false)
  })
})
