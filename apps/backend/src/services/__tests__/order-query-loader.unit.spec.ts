import { loadOrderQueryPage } from "../order-query-loader"

const order = (id: string, customer_id: string) => ({
  id,
  customer_id,
  display_id: 1,
  created_at: new Date("2026-09-03T10:00:00Z"),
  total: 1_000,
  email: "customer@example.com",
})

describe("order-query loader", () => {
  it("uses four reads for a twenty-row page, not one extra read per row", async () => {
    const pageOrders = Array.from({ length: 20 }, (_, index) =>
      order(`order_${index}`, `customer_${index}`),
    )
    const loadPage = jest.fn().mockResolvedValue({
      orders: pageOrders,
      count: 20,
      offset: 0,
      limit: 20,
    })
    const loadOrdersForCustomers = jest.fn().mockResolvedValue(pageOrders)
    const loadStatuses = jest.fn().mockResolvedValue([])
    const loadHistory = jest.fn().mockResolvedValue([])

    await loadOrderQueryPage({
      loadPage,
      loadOrdersForCustomers,
      loadStatuses,
      loadHistory,
    })

    expect(loadPage).toHaveBeenCalledTimes(1)
    expect(loadOrdersForCustomers).toHaveBeenCalledTimes(1)
    expect(loadStatuses).toHaveBeenCalledTimes(1)
    expect(loadHistory).toHaveBeenCalledTimes(1)
  })

  /*
    The customer's orders off the page. WHAT TURNS IT RED: their statuses not read, so a closed order counts as open and an unsuccessful one
    is not counted (card 52fe30b1).
  */
  it("tells a customer's signals from all of the customer's orders, not only from those on the page", async () => {
    const statuses = [
      { order_id: "order_here", status: "stocking" },
      { order_id: "order_closed", status: "closed" },
      { order_id: "order_failed", status: "closed_unsuccessfully" },
    ]
    const page = await loadOrderQueryPage({
      loadPage: async () => ({ orders: [order("order_here", "customer_1")], count: 1, offset: 0, limit: 1 }),
      loadOrdersForCustomers: async () => ["order_here", "order_closed", "order_failed"].map((id) => order(id, "customer_1")),
      loadStatuses: async (ids) => statuses.filter((status) => ids.includes(status.order_id)) as never,
      loadHistory: async () => [],
    })

    expect(page.orders[0].customer_signals).toMatchObject({ unsuccessful_closed_order_count: 1, has_other_open_order: false })
  })

  it("reads the status of a guest's order too, who has no customer orders", async () => {
    const page = await loadOrderQueryPage({
      loadPage: async () => ({ orders: [{ ...order("order_guest", ""), customer_id: null }], count: 1, offset: 0, limit: 1 }) as never,
      loadOrdersForCustomers: async () => [],
      loadStatuses: async (ids) => ids.map((order_id) => ({ order_id, status: "stocking" })) as never,
      loadHistory: async () => [],
    })
    expect(page.orders[0].business_status.code).toBe("stocking")
  })
})
