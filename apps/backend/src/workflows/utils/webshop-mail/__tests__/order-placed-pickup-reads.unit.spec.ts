import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { ORDER_BUSINESS_STATUS_MODULE } from "../../../../modules/order-business-status"
import { SPLIT_LOCK_KEY } from "../../split-completion"
import { CONFIRMED_WITHOUT_PICKUP_KEY, orderMailOperations } from "../operations"

/**
 * THE READS AND THE MARK OF THE LATE PICKUP CONFIRMATION (card 9bd4da02). What turns it red: the mark written under
 * another key than the one read; a canceled or unsuccessfully closed shipped order not seen as called off; the shared
 * hold read from a canceled or unshared payment.
 */
type World = { order?: Record<string, unknown>; status?: string | null; payments?: unknown[] }

const world = (over: World = {}) => {
  const updates: unknown[] = []
  const locks: string[] = []
  const container = {
    resolve: (key: string) => {
      if (key === ContainerRegistrationKeys.QUERY)
        return {
          graph: async (q: { fields: string[] }) => ({
            data: [
              q.fields.includes("canceled_at")
                ? (over.order ?? { metadata: { [CONFIRMED_WITHOUT_PICKUP_KEY]: true } })
                : { payment_collections: [{ payments: over.payments ?? [] }] },
            ],
          }),
        }
      if (key === ORDER_BUSINESS_STATUS_MODULE)
        return { listOrderBusinessStatusModels: async () => (over.status ? [{ order_id: "order_s", status: over.status }] : []) }
      if (key === Modules.LOCKING)
        return {
          execute: async (name: string, job: () => Promise<unknown>) => {
            locks.push(name)
            return job()
          },
        }
      if (key === Modules.ORDER)
        return {
          updateOrders: async (rows: unknown) => {
            updates.push(rows)
          },
        }
      return { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
    },
  }
  return { ops: orderMailOperations(container as never), updates, locks }
}

const share = (own: number, total: number) => ({ stripe_share: { transactionId: "pi_1", own, total } })

describe("the late pickup confirmation's reads", () => {
  it("writes the mark it later reads", async () => {
    const { ops, updates } = world()
    await ops.markWithoutPickup("order_s")
    expect(updates).toEqual([[{ id: "order_s", metadata: { [CONFIRMED_WITHOUT_PICKUP_KEY]: true } }]])
    expect(await ops.shippedOrderOf("order_s")).toEqual({ without_pickup: true, called_off: false })
  })

  it.each([
    ["canceled", { order: { canceled_at: "2026-12-26T10:00:00Z", metadata: {} } }],
    ["closed as unsuccessful", { status: "closed_unsuccessfully" }],
  ])("sees a %s shipped order as called off", async (_name, over) => {
    expect((await world(over).ops.shippedOrderOf("order_s")).called_off).toBe(true)
  })

  it("takes the split's own lock around the job", async () => {
    const { ops, locks } = world()
    expect(await ops.withSplitLock("cart_s", async () => 7)).toBe(7)
    expect(locks).toEqual([SPLIT_LOCK_KEY("cart_s")])
  })

  it.each([
    ["a shared payment", [{ data: share(1000, 4000) }], { total: 4000, own: 1000 }],
    ["a canceled one", [{ data: share(1000, 4000), canceled_at: "2026-12-26T10:00:00Z" }], null],
    ["an unshared one", [{ data: share(4000, 4000) }], null],
    ["no payment", [], null],
  ])("reads the shared hold of %s", async (_name, payments, expected) => {
    expect(await world({ payments }).ops.sharedHoldOf("order_s")).toEqual(expected)
  })
})
