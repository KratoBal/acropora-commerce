import { ORDER_BUSINESS_STATUS_MODULE } from "../../../modules/order-business-status"
import { closedWithLivePickup } from "../closed-with-live-pickup"

/**
 * THE PAIR THE LOCK CANNOT PREVENT (card 04d5ffc8). What turns it red: a live
 * pickup order beside a closed shipped one not listed; a canceled, closed or
 * unmade pickup order listed; a one-sided link listed; a taken or unshared card
 * payment called unpaid.
 */
const SINCE = new Date("2026-11-26T00:00:00.000Z")
const CLOSED_AT = "2026-12-26T10:00:00.000Z"
const share = { stripe_share: { transactionId: "pi_1", own: 4700, total: 15700 } }

type World = {
  pickupOrder?: { id: string; canceled_at?: string | null } | null
  pickupStatus?: string | null
  pickupParent?: string
  payments?: unknown[]
}

const world = (over: World = {}) => {
  const asked: unknown[] = []
  const pickupOrder = over.pickupOrder === undefined ? { id: "order_p", canceled_at: null } : over.pickupOrder
  const graph = async (q: { entity: string; filters: Record<string, unknown> }) => {
    if (q.entity === "order")
      return { data: [{ id: "order_s", payment_collections: [{ payments: over.payments ?? [{ data: share, captures: [] }] }] }] }
    if (q.filters.order_id)
      return {
        data: [
          { order_id: "order_s", order: { display_id: 60 }, cart: { id: "cart_s", metadata: { acropora_pickup_cart_id: "cart_p" } } },
        ],
      }
    return {
      data: pickupOrder
        ? [
            {
              cart_id: "cart_p",
              order_id: pickupOrder.id,
              order: { display_id: 61, canceled_at: pickupOrder.canceled_at },
              cart: { metadata: { acropora_parent_cart_id: over.pickupParent ?? "cart_s" } },
            },
          ]
        : [],
    }
  }
  const statuses = {
    listOrderBusinessStatusModels: async (filters: Record<string, unknown>) => {
      asked.push(filters)
      if (filters.status) return [{ order_id: "order_s", status: "closed_unsuccessfully", updated_at: CLOSED_AT }]
      return over.pickupStatus ? [{ order_id: "order_p", status: over.pickupStatus }] : []
    },
  }
  const container = { resolve: (key: string) => (key === ORDER_BUSINESS_STATUS_MODULE ? statuses : { graph }) }
  return { found: closedWithLivePickup(container as never, SINCE), asked }
}

describe("closedWithLivePickup", () => {
  it("finds the live pickup order of an order closed as unsuccessful since the window", async () => {
    const { found, asked } = world()
    expect(await found).toEqual([
      {
        order_id: "order_s",
        display_id: 60,
        parent_cart_id: "cart_s",
        pickup_cart_id: "cart_p",
        pickup_order: { order_id: "order_p", display_id: 61 },
        closed_at: new Date(CLOSED_AT),
        card_unpaid: true,
      },
    ])
    expect(asked[0]).toEqual({ status: "closed_unsuccessfully", updated_at: { $gte: SINCE } })
  })

  it.each([
    ["no pickup order was made", { pickupOrder: null }],
    ["the pickup order is canceled", { pickupOrder: { id: "order_p", canceled_at: CLOSED_AT } }],
    ["the pickup order is closed", { pickupStatus: "closed" }],
    ["the pickup order is closed as unsuccessful", { pickupStatus: "closed_unsuccessfully" }],
    ["the pickup cart names another parent", { pickupParent: "cart_other" }],
  ] as const)("lists nothing when %s", async (_name, over) => {
    expect(await world(over).found).toEqual([])
  })

  it("keeps a live pickup order whose status moved on without ending", async () => {
    expect(await world({ pickupStatus: "ready_for_pickup" }).found).toHaveLength(1)
  })

  it.each([
    ["money was taken", [{ data: share, captures: [{ amount: 4700 }] }]],
    ["the payment is not shared", [{ data: {}, captures: [] }]],
  ])("does not call the card unpaid when %s", async (_name, payments) => {
    expect((await world({ payments }).found)[0]?.card_unpaid).toBe(false)
  })
})
