import middlewares from "../middlewares"
import { storeOrderMetadata } from "../store-order-metadata"

/** What the customer receives after the middleware, for a route that answers `body`. */
const answered = (body: unknown) => {
  let sent: any
  const res = { json: (value: unknown) => ((sent = value), res) } as any
  const next = jest.fn()
  storeOrderMetadata({} as any, res, next)
  expect(next).toHaveBeenCalledTimes(1)
  res.json(body)
  return sent
}

// card 31c4bff2: the names are what a settled refund, a transfer switch, a sent-back transfer and a point change record
const metadata = {
  acropora_pickup_order_id: "order_pickup",
  acropora_parent_order_id: "order_parent",
  acropora_payment_switch: { state: "done", by: "Teszt Munkatárs" },
  acropora_transfer_refund: { by: "Teszt Munkatárs" },
  acropora_point_changes: [{ by: "Teszt Munkatárs" }],
  unknown_key_of_tomorrow: "x",
}
const allowed = { acropora_pickup_order_id: "order_pickup", acropora_parent_order_id: "order_parent" }

describe("storeOrderMetadata", () => {
  it("keeps only the listed keys in the order list, and leaves the rest of the answer", () => {
    const sent = answered({ orders: [{ id: "a", metadata }, { id: "b", metadata: null }, { id: "c" }], count: 3 })
    expect(sent).toEqual({ orders: [{ id: "a", metadata: allowed }, { id: "b", metadata: null }, { id: "c" }], count: 3 })
    expect(JSON.stringify(sent)).not.toContain("Teszt Munkatárs")
  })

  it("does the same for a single order, and passes an answer without one as it is", () => {
    expect(answered({ order: { id: "a", metadata } })).toEqual({ order: { id: "a", metadata: allowed } })
    expect(answered({ type: "not_found", message: "Order not found" })).toEqual({ type: "not_found", message: "Order not found" })
    expect(answered(null)).toBeNull()
  })

  it("filters the orders inside the customer's own record", () => {
    const sent = answered({ customer: { id: "cus", metadata: { own: 1 }, orders: [{ id: "a", metadata }] } })
    expect(sent).toEqual({ customer: { id: "cus", metadata: { own: 1 }, orders: [{ id: "a", metadata: allowed }] } })
    expect(answered({ customer: { id: "cus" } })).toEqual({ customer: { id: "cus" } })
  })

  it.each(["/store/orders", "/store/customers/me"])("stands on every route under %s: a prefix matcher with no method", (matcher) => {
    const route = middlewares.routes?.find((entry) => entry.matcher === matcher && !(entry as any).method && !(entry as any).methods)
    expect(route?.middlewares).toEqual([storeOrderMetadata])
  })
})
