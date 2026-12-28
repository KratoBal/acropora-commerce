import { ORDER_BUSINESS_STATUS_MODULE } from "../../../modules/order-business-status"
import { ALERT_AFTER_MINUTES, PICKUP_RETRY_SKIP_METADATA_KEY } from "../pickup-retry"
import { computePickupState, pickupStateOperations, type PickupStateOperations } from "../pickup-state"

const NOW = new Date("2026-12-26T12:00:00Z")
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString()

type Cart = NonNullable<Awaited<ReturnType<PickupStateOperations["cart"]>>>

/** A shipped order (order_A, cart_A) whose pickup cart is still open. */
const world = (
  over: { parent?: Partial<Cart>; pickup?: Partial<Cart> | null; pickupOrder?: string | null; held?: boolean; canceled?: boolean } = {}
) => {
  const parent: Cart = {
    id: "cart_A",
    completed_at: ago(5),
    metadata: { acropora_pickup_cart_id: "cart_B" },
    ...over.parent,
  }
  const pickup: Cart | null =
    over.pickup === null
      ? null
      : {
          id: "cart_B",
          completed_at: null,
          metadata: { acropora_parent_cart_id: "cart_A" },
          items: [{ product_title: "Bohóchal", title: "M", quantity: 2 }],
          ...over.pickup,
        }
  const ops: PickupStateOperations = {
    cartOfOrder: async (id) => (id === "order_A" ? "cart_A" : null),
    cart: async (id) => (id === "cart_A" ? parent : id === "cart_B" ? pickup : null),
    orderOfCart: async (id) => (id === "cart_B" ? (over.pickupOrder ?? null) : null),
    sharedCardHold: async (id) => id === "order_A" && !!over.held,
    orderCalledOff: async (id) => id === "order_A" && !!over.canceled,
  }
  return ops
}

const stateOf = async (ops: PickupStateOperations) => (await computePickupState(ops, "order_A", NOW)).state

describe("computePickupState", () => {
  it("is preparing while the pickup order is missing for less than the alert time, with the lines", async () => {
    expect(await computePickupState(world(), "order_A", NOW)).toEqual({
      state: "preparing",
      items: [{ title: "Bohóchal", quantity: 2 }],
      card_held: false,
    })
    expect(await stateOf(world({ parent: { completed_at: ago(ALERT_AFTER_MINUTES - 1) } }))).toBe("preparing")
  })

  it("asks for patience from the alert time on, the same constant as the retry job", async () => {
    expect(await stateOf(world({ parent: { completed_at: ago(ALERT_AFTER_MINUTES) } }))).toBe("contact")
    expect(await stateOf(world({ parent: { completed_at: ago(9 * 24 * 60) } }))).toBe("contact")
  })

  it("says contact at once when the shipped order was canceled: the pickup part is not coming", async () => {
    expect(await stateOf(world({ canceled: true }))).toBe("contact")
  })

  it("says contact at once when a person stopped the retry, and tells no reason", async () => {
    const answer = await computePickupState(
      world({
        parent: {
          metadata: {
            acropora_pickup_cart_id: "cart_B",
            [PICKUP_RETRY_SKIP_METADATA_KEY]: { at: ago(1), reason: "elfogyott", by: "Bolti Béla" },
          },
        },
      }),
      "order_A",
      NOW
    )
    expect(answer.state).toBe("contact")
    expect(JSON.stringify(answer)).not.toMatch(/elfogyott|Béla/)
  })

  it("a cleared stop mark does not count", async () => {
    const metadata = { acropora_pickup_cart_id: "cart_B", [PICKUP_RETRY_SKIP_METADATA_KEY]: null }
    expect(await stateOf(world({ parent: { metadata } }))).toBe("preparing")
  })

  it("names the pickup order once it exists, even long after", async () => {
    const ops = world({
      parent: { completed_at: ago(600) },
      pickup: { completed_at: ago(1) },
      pickupOrder: "order_B",
    })
    expect(await computePickupState(ops, "order_A", NOW)).toEqual({ state: "done", order_id: "order_B" })
  })

  it("names the variant, so two sizes do not read the same", async () => {
    const items = [
      { product_title: "Bohóchal", variant_title: "M", quantity: 1 },
      { product_title: "Bohóchal", variant_title: "L", quantity: 1 },
      { product_title: "Garnéla", variant_title: "Default variant", quantity: 1 },
      { product_title: "Csiga", variant_title: "Csiga", quantity: 1 },
      // imported names differ in spacing and case only (test shop, 2026-12-28): not a variant
      { product_title: "Szárazkő (élőkőből)", variant_title: "Szárazkő  (ÉLŐKŐBŐL)", quantity: 1 },
    ]
    expect(await computePickupState(world({ pickup: { items } }), "order_A", NOW)).toMatchObject({
      items: [{ title: "Bohóchal (M)" }, { title: "Bohóchal (L)" }, { title: "Garnéla" }, { title: "Csiga" }, { title: "Szárazkő (élőkőből)" }],
    })
  })

  // barracuda, #1275: a shared payment keeps the link to an emptied pickup cart, and the card still holds that part
  it("an emptied pickup cart of a shared card payment asks to get in touch, without lines", async () => {
    expect(await computePickupState(world({ held: true, pickup: { items: [] } }), "order_A", NOW)).toEqual({
      state: "contact",
      items: [],
      card_held: true,
    })
    expect(await stateOf(world({ pickup: { items: [] } }))).toBe("none")
    expect(await stateOf(world({ held: true, pickup: { items: [] }, parent: { completed_at: null } }))).toBe("none")
  })

  it("says that the card holds both parts, while the pickup order is missing", async () => {
    expect(await computePickupState(world({ held: true }), "order_A", NOW)).toMatchObject({ card_held: true })
    const late = world({ held: true, parent: { completed_at: ago(600) } })
    expect(await computePickupState(late, "order_A", NOW)).toMatchObject({ state: "contact", card_held: true })
  })

  it("says nothing for an ordinary order", async () => {
    expect(await stateOf(world({ parent: { metadata: null } }))).toBe("none")
    expect((await computePickupState(world(), "order_X", NOW)).state).toBe("none")
  })

  it("says nothing for a linked pickup cart that was emptied (failed placement, lines moved back)", async () => {
    expect(await stateOf(world({ pickup: { items: [] } }))).toBe("none")
  })

  it("says nothing unless the pickup cart names the shipped cart back", async () => {
    expect(await stateOf(world({ pickup: { metadata: { acropora_parent_cart_id: "cart_Z" } } }))).toBe("none")
    expect(await stateOf(world({ pickup: null }))).toBe("none")
  })
})

describe("pickupStateOperations", () => {
  it("goes from the order to its cart and from the pickup cart to its order", async () => {
    const asked: any[] = []
    const graph = async (query: any) => {
      asked.push(query)
      return { data: [query.filters.order_id ? { cart_id: "cart_1" } : { order_id: "o_2" }] }
    }
    const ops = pickupStateOperations({ resolve: () => ({ graph }) } as never)
    expect(await ops.cartOfOrder("o_1")).toBe("cart_1")
    expect(await ops.orderOfCart("cart_2")).toBe("o_2")
    expect(asked[0]).toMatchObject({ entity: "order_cart", filters: { order_id: "o_1" } })
    expect(asked[1]).toMatchObject({ entity: "order_cart", filters: { cart_id: "cart_2" } })
  })
})

describe("the shared card hold", () => {
  const share = (own: number, total: number) => ({ stripe_share: { transactionId: "pi_1", own, total } })
  const held = (payments: unknown[]) =>
    pickupStateOperations({
      resolve: () => ({ graph: async () => ({ data: [{ payment_collections: [{ payments }] }] }) }),
    } as never).sharedCardHold("order_A")

  it("is a live card payment covering more than this order", async () => {
    expect(await held([{ data: share(9800, 21800), canceled_at: null }])).toBe(true)
  })

  it("is not a plain card payment, cash on delivery, a released hold, or no payment", async () => {
    expect(await held([{ data: share(9800, 9800), canceled_at: null }])).toBe(false)
    expect(await held([{ data: {}, canceled_at: null }])).toBe(false)
    expect(await held([{ data: share(9800, 21800), canceled_at: "2026-12-27T00:00:00Z" }])).toBe(false)
    expect(await held([])).toBe(false)
  })
})

describe("a called-off order", () => {
  const calledOff = (canceled_at: string | null, status: string | null) =>
    pickupStateOperations({
      resolve: (key: string) =>
        key === ORDER_BUSINESS_STATUS_MODULE
          ? { listOrderBusinessStatusModels: async () => (status ? [{ order_id: "order_A", status }] : []) }
          : { graph: async () => ({ data: [{ canceled_at }] }) },
    } as never).orderCalledOff("order_A")

  it("is one canceled, or closed as unsuccessful", async () => {
    expect(await calledOff("2026-12-26T00:00:00Z", null)).toBe(true)
    expect(await calledOff(null, "closed_unsuccessfully")).toBe(true)
    expect(await calledOff(null, "stocking")).toBe(false)
    expect(await calledOff(null, null)).toBe(false)
  })
})
