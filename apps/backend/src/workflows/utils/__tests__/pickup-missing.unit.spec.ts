import { computePickupMissing, type PickupMissingOperations } from "../pickup-missing"
import type { PickupState } from "../pickup-state"

/**
 * WHAT THE OS SAYS BEFORE A CLOSE (card c550937d). What must fail: a warning
 * with nothing missing; no warning while the pickup order is missing; a hold
 * said released by a close that cannot cancel the order.
 */
const missing: PickupState = { state: "preparing", items: [{ title: "Bohóchal", quantity: 1 }], card_held: true }
const ops = (
  state: PickupState,
  order: { status: string; openFulfillments: number } | null = { status: "pending", openFulfillments: 0 }
): PickupMissingOperations => ({ pickupState: async () => state, orderFacts: async () => order })

describe("computePickupMissing", () => {
  it("says the hold and that the close cancels the order", async () => {
    expect(await computePickupMissing(ops(missing), "o")).toEqual({ card_held: true, close_cancels: true })
    expect(await computePickupMissing(ops({ ...missing, state: "contact", card_held: false }), "o")).toEqual({
      card_held: false,
      close_cancels: true,
    })
  })

  it.each([
    ["a live fulfillment", { status: "pending", openFulfillments: 1 }],
    ["a completed order", { status: "completed", openFulfillments: 0 }],
  ])("says the close does not cancel: %s", async (_name, order) => {
    expect(await computePickupMissing(ops(missing, order), "o")).toEqual({ card_held: true, close_cancels: false })
  })

  it("is null when no pickup order is missing, or the order is already canceled", async () => {
    expect(await computePickupMissing(ops({ state: "none" }), "o")).toBeNull()
    expect(await computePickupMissing(ops({ state: "done", order_id: "o2" }), "o")).toBeNull()
    expect(await computePickupMissing(ops(missing, { status: "canceled", openFulfillments: 0 }), "o")).toBeNull()
    expect(await computePickupMissing(ops(missing, null), "o")).toBeNull()
  })
})
