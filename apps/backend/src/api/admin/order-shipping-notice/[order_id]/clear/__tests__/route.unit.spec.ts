const updateOrder = jest.fn()
jest.mock("@medusajs/medusa/core-flows", () => ({ updateOrderWorkflow: () => ({ run: (args: unknown) => updateOrder(args) }) }))

import { AdminClearShippingTracking } from "../../../validators"
import { POST } from "../route"

/*
  WHAT TURNS THIS RED (card 16852913). The number of another, newer parcel taken off; the write going through the update workflow,
  which refuses a canceled order; a key left behind, or one that is not ours sent; an unknown order answered as done.
*/
const TRACKED = {
  acropora_tracking_carrier: "mpl",
  acropora_tracking_number: "PNRB250000193",
  acropora_tracking_url: "https://carrier.example/t/1",
  acropora_customer_note: "kapucsengő",
}

const call = async (order: { status?: string; metadata?: Record<string, unknown> | null } | null, tracking_number = "PNRB250000193") => {
  const updateOrders = jest.fn(async () => [])
  const info = jest.fn()
  const graph = jest.fn(async () => ({ data: order ? [{ id: "order_596", ...order }] : [] }))
  const services: Record<string, unknown> = { query: { graph }, order: { updateOrders }, logger: { info } }
  const json = jest.fn()
  const status = jest.fn(() => ({ json }))
  await POST(
    {
      params: { order_id: "order_596" },
      validatedBody: { tracking_number },
      auth_context: { actor_id: "user_os" },
      scope: { resolve: (key: string) => services[key] },
    } as never,
    { json, status } as never,
  )
  return { updateOrders, info, graph, json, status }
}

afterEach(() => updateOrder.mockReset())

describe("POST /admin/order-shipping-notice/:order_id/clear", () => {
  it("a canceled order: the three keys are emptied through the order module, nothing else is sent", async () => {
    const { updateOrders, graph, json, info } = await call({ status: "canceled", metadata: TRACKED })
    expect(graph).toHaveBeenCalledWith(expect.objectContaining({ entity: "order", filters: { id: "order_596" } }))
    expect(updateOrders).toHaveBeenCalledTimes(1)
    expect(updateOrders).toHaveBeenCalledWith([
      { id: "order_596", metadata: { acropora_tracking_carrier: "", acropora_tracking_number: "", acropora_tracking_url: "" } },
    ])
    expect(updateOrder).not.toHaveBeenCalled()
    expect(json).toHaveBeenCalledWith({ cleared: true })
    expect(info).toHaveBeenCalledWith(expect.stringContaining("user_os"))
  })

  it("another parcel's number stands there: it stays", async () => {
    const { updateOrders, json, info } = await call({ metadata: { ...TRACKED, acropora_tracking_number: "PNRB250000194" } })
    expect(updateOrders).not.toHaveBeenCalled()
    expect(json).toHaveBeenCalledWith({ cleared: false })
    expect(info).not.toHaveBeenCalled()
  })

  it("no number on the order: nothing is written", async () => {
    for (const metadata of [null, {}, { ...TRACKED, acropora_tracking_number: "" }]) {
      const { updateOrders, json } = await call({ metadata })
      expect(updateOrders).not.toHaveBeenCalled()
      expect(json).toHaveBeenCalledWith({ cleared: false })
    }
  })

  it("no such order: 404, nothing written", async () => {
    const { updateOrders, status } = await call(null)
    expect(status).toHaveBeenCalledWith(404)
    expect(updateOrders).not.toHaveBeenCalled()
  })

  it("the body is the number and nothing else", () => {
    expect(AdminClearShippingTracking.safeParse({ tracking_number: " PNRB250000193 " }).data).toEqual({ tracking_number: "PNRB250000193" })
    for (const body of [{}, { tracking_number: "  " }, { tracking_number: 5 }, { tracking_number: "A", carrier: "mpl" }])
      expect(AdminClearShippingTracking.safeParse(body).success).toBe(false)
  })
})
