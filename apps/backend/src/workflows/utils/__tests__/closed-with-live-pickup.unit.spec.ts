import { ORDER_BUSINESS_STATUS_MODULE } from "../../../modules/order-business-status"
import { closedWithLivePickup } from "../closed-with-live-pickup"

/**
 * THE PAIR THE LOCK CANNOT PREVENT (card 04d5ffc8). What turns it red: a live
 * pickup order unpaid by the shared card, or made after the close, not listed;
 * a paid or cash pickup order made before the close listed; a canceled, closed
 * or unmade one listed; a one-sided link listed; the shipped order's payments
 * (a difference paid there) read instead of the pickup order's.
 */
const SINCE = new Date("2026-11-26T00:00:00.000Z")
const CLOSED_AT = "2026-12-26T10:00:00.000Z"
const BEFORE = "2026-12-20T10:00:00.000Z"
const AFTER = "2026-12-26T10:00:03.000Z"
const joined = { stripe_share: { transactionId: "pi_1", own: 11000, total: 15700, joined: true } }
const HELD = [{ data: joined, captures: [] }]
const TAKEN = [{ data: joined, captures: [{ amount: 11000 }] }]
const CASH = [{ data: {}, captures: [] }]

type World = {
  pickupOrder?: { id: string; canceled_at?: string | null } | null
  pickupStatus?: string | null
  pickupParent?: string
  /** when the pickup order was made */
  madeAt?: string
  /** the PICKUP order's payments */
  payments?: unknown[]
}

const world = (over: World = {}) => {
  const asked: unknown[] = []
  const pickupOrder = over.pickupOrder === undefined ? { id: "order_p", canceled_at: null } : over.pickupOrder
  const graph = async (q: { entity: string; filters: Record<string, unknown> }) => {
    if (q.entity === "order") {
      // only the order asked for: the shipped order's paid difference must not be read
      const rows = [
        { id: "order_s", payment_collections: [{ payments: [{ data: {}, captures: [{ amount: 500 }] }] }] },
        { id: "order_p", payment_collections: [{ payments: over.payments ?? HELD }] },
      ]
      return { data: rows.filter((row) => (q.filters.id as string[]).includes(row.id)) }
    }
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
              order: { display_id: 61, canceled_at: pickupOrder.canceled_at, created_at: over.madeAt ?? BEFORE },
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
  it("finds the pickup order the shared card has not paid, of an order closed since the window", async () => {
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
    ["the shared card took the pickup part before the close (a returned parcel)", { payments: TAKEN }],
    ["a cash pickup order stood before the close", { payments: CASH }],
  ] as const)("lists nothing when %s", async (_name, over) => {
    expect(await world(over as World).found).toEqual([])
  })

  it("keeps a live pickup order whose status moved on without ending", async () => {
    expect(await world({ pickupStatus: "ready_for_pickup" }).found).toHaveLength(1)
  })

  it.each([
    ["a cash pickup order", CASH],
    ["a paid one", TAKEN],
  ])("lists %s made after the close, without calling the card unpaid", async (_name, payments) => {
    const found = await world({ madeAt: AFTER, payments }).found
    expect(found).toHaveLength(1)
    expect(found[0]?.card_unpaid).toBe(false)
  })

  it("a difference paid beside the held shared payment does not count as the pickup part", async () => {
    const found = await world({ payments: [...HELD, { data: {}, captures: [{ amount: 500 }] }] }).found
    expect(found[0]?.card_unpaid).toBe(true)
  })
})
