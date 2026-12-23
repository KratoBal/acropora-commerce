import { Modules } from "@medusajs/framework/utils"

import { ORDER_BUSINESS_STATUS_MODULE } from "../../../../modules/order-business-status"
import { stockSettlementOperations } from "../operations"
import { restoreStock, settleStock } from "../settle"

/** A container with the modules the adapter calls; every stock write notes whether its item's lock was held. */
const container = () => {
  const held = new Set<string>()
  const writes: string[] = []
  const unlocked: string[] = []
  const state = {
    stocked: 5,
    metadata: {} as Record<string, unknown>,
    reservations: [{ id: "res_1", line_item_id: "i1", inventory_item_id: "iitem_a", location_id: "sloc_1", quantity: 3, allow_backorder: false }],
  }
  const note = (what: string, item: string) => {
    writes.push(what)
    if (!held.has(item)) unlocked.push(what)
  }
  const inventory = {
    listReservationItems: async () => state.reservations.map((r) => ({ ...r })),
    retrieveInventoryLevelByItemAndLocation: async () => ({ stocked_quantity: state.stocked }),
    adjustInventory: async (item: string, _location: string, delta: number) => {
      note("adjust", item)
      state.stocked += delta
    },
    updateReservationItems: async ([update]: [{ id: string; quantity?: number; allow_backorder?: boolean }]) => {
      const found = state.reservations.find((r) => r.id === update.id)!
      note("update", found.inventory_item_id)
      Object.assign(found, update)
    },
    deleteReservationItems: async ([id]: string[]) => {
      note("delete", state.reservations.find((r) => r.id === id)!.inventory_item_id)
      state.reservations = state.reservations.filter((r) => r.id !== id)
    },
    createReservationItems: async ([reservation]: [(typeof state.reservations)[number]]) => {
      note("create", reservation.inventory_item_id)
      const created = { ...reservation, id: "res_2" }
      state.reservations.push(created)
      return [created]
    },
  }
  const modules: Record<string, unknown> = {
    [Modules.INVENTORY]: inventory,
    [Modules.LOCKING]: {
      execute: async (key: string, job: () => Promise<unknown>) => {
        held.add(key)
        try {
          return await job()
        } finally {
          held.delete(key)
        }
      },
    },
    [Modules.ORDER]: {
      updateOrders: async ([update]: [{ metadata: Record<string, unknown> }]) => {
        state.metadata = { ...state.metadata, ...structuredClone(update.metadata) }
      },
    },
    [ORDER_BUSINESS_STATUS_MODULE]: { listOrderBusinessStatusModels: async () => [{ status: "stocking" }] },
    query: {
      graph: async ({ entity }: { entity: string }) =>
        entity === "order"
          ? { data: [{ status: "pending", metadata: structuredClone(state.metadata), items: [{ id: "i1", variant_id: "var_1" }] }] }
          : { data: [{ inventory_items: [{ inventory_item_id: "iitem_a", required_quantity: 1 }] }] },
    },
  }
  return { resolve: (key: string) => modules[key], state, writes, unlocked }
}

describe("the Medusa adapter", () => {
  it("writes stock and reservations only under the inventory item's lock (Medusa's own key)", async () => {
    const c = container()
    const ops = stockSettlementOperations(c as never)
    const input = { invoice_id: "inv_1", lines: [{ item_id: "i1", quantity: 1 }] }
    await settleStock("order_1", input, ops)
    await restoreStock("order_1", input, ops)
    await settleStock("order_1", { invoice_id: "inv_2", lines: [{ item_id: "i1", quantity: 3 }] }, ops)
    await restoreStock("order_1", { invoice_id: "inv_2", lines: [{ item_id: "i1", quantity: 3 }] }, ops)
    expect(c.writes).toEqual(expect.arrayContaining(["adjust", "update", "delete", "create"]))
    expect(c.unlocked).toEqual([])
    expect([c.state.stocked, c.state.reservations.map((r) => r.quantity)]).toEqual([5, [3]])
  })
})
