import type { MedusaContainer } from "@medusajs/framework/types"

import { orderCancelOperations } from "./order-cancel-guard-operations"
import { computePickupState, pickupStateOperations, type PickupState } from "./pickup-state"

/**
 * WHAT A CLOSE OF THIS SHIPPED ORDER WOULD END, for the OS to say before the
 * operator confirms it (card c550937d). Null: no pickup order is missing.
 *
 * `close_cancels`: the unsuccessful close will cancel the order in Medusa,
 * which releases the card hold. An order with a live fulfillment (or a
 * completed one) is closed without a cancel: the pickup order is not made any
 * more either, but the hold stays for a person to release
 * (`cancel-on-unsuccessful-close.ts`, the same two conditions).
 */
export type PickupMissing = { card_held: boolean; close_cancels: boolean }

export type PickupMissingOperations = {
  pickupState(orderId: string): Promise<PickupState>
  orderFacts(orderId: string): Promise<{ status: string; openFulfillments: number } | null>
}

export const computePickupMissing = async (
  ops: PickupMissingOperations,
  orderId: string
): Promise<PickupMissing | null> => {
  const pickup = await ops.pickupState(orderId)
  if (pickup.state !== "preparing" && pickup.state !== "contact") return null
  const order = await ops.orderFacts(orderId)
  // a canceled order has nothing left to close
  if (!order || order.status === "canceled") return null
  return {
    card_held: pickup.card_held,
    close_cancels: order.status !== "completed" && order.openFulfillments === 0,
  }
}

export const pickupMissingOperations = (container: MedusaContainer): PickupMissingOperations => ({
  pickupState: (orderId) => computePickupState(pickupStateOperations(container), orderId),
  orderFacts: (orderId) => orderCancelOperations(container, undefined).load(orderId),
})
