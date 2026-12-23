import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"

import { ORDER_BUSINESS_STATUS_MODULE } from "../../../modules/order-business-status"
import type OrderBusinessStatusModuleService from "../../../modules/order-business-status/service"
import { isLockTimeout } from "../cart-hold"
import { medusaNumber } from "../medusa-number"
import {
  STOCK_SETTLEMENTS_KEY,
  type StockOrderState,
  type StockReservation,
  type StockSettlementOperations,
} from "./settle"

export const WEBSHOP_STOCK_LOCK_KEY = (orderId: string) => `webshop-stock:${orderId}`

/** The stock settlement's side of Medusa (`settle.ts`). */
export const stockSettlementOperations = (container: MedusaContainer): StockSettlementOperations => {
  const inventory = () => container.resolve(Modules.INVENTORY)

  /*
    A change of a reservation's quantity is checked against the free stock even when it only shrinks, and the free stock
    may be below zero here (the piece left `stocked_quantity` first). So the change goes with leave to go over the stock,
    and the reservation gets its own leave back right after.
  */
  const update = async (id: string, quantity: number, allowBackorder: boolean) => {
    await inventory().updateReservationItems([{ id, quantity, allow_backorder: true }])
    if (!allowBackorder) await inventory().updateReservationItems([{ id, allow_backorder: false }])
  }

  const locked = async <T>(key: string, job: () => Promise<T>): Promise<T> => {
    try {
      return await container.resolve(Modules.LOCKING).execute(key, job, { timeout: 60 })
    } catch (error) {
      if (isLockTimeout(error))
        throw new MedusaError(MedusaError.Types.CONFLICT, "A rendelés készletén épp fut egy másik művelet, próbáld újra.")
      throw error
    }
  }

  return {
    withLock: (orderId, job) => locked(WEBSHOP_STOCK_LOCK_KEY(orderId), job),
    // the bare id: the key Medusa's reserve-inventory and reservation steps lock on
    withItemLock: (inventoryItemId, job) => locked(inventoryItemId, job),

    loadOrder: async (orderId) => {
      const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "order",
        filters: { id: orderId },
        fields: ["id", "status", "metadata", "items.id", "items.variant_id"],
      })
      const order = data?.[0] as
        | { status: string; metadata?: Record<string, unknown> | null; items?: ({ id: string; variant_id?: string | null } | null)[] }
        | undefined
      if (!order) return null
      const statuses = container.resolve<OrderBusinessStatusModuleService>(ORDER_BUSINESS_STATUS_MODULE)
      const [business] = await statuses.listOrderBusinessStatusModels({ order_id: orderId })
      const status = (business as { status?: string } | undefined)?.status
      const state: StockOrderState =
        order.status === "canceled" || status === "closed_unsuccessfully" ? "gone" : status === "closed" ? "closed" : "live"
      return {
        state,
        metadata: order.metadata ?? null,
        items: (order.items ?? []).flatMap((item) => (item ? [{ id: item.id, variant_id: item.variant_id ?? null }] : [])),
      }
    },

    saveJournal: async (orderId, journal) => {
      await container.resolve(Modules.ORDER).updateOrders([{ id: orderId, metadata: { [STOCK_SETTLEMENTS_KEY]: journal } }])
    },

    reservations: async (lineItemIds) => {
      if (!lineItemIds.length) return []
      const found = (await inventory().listReservationItems({ line_item_id: lineItemIds }, { take: null })) as unknown as Array<{
        id: string
        line_item_id?: string | null
        inventory_item_id: string
        location_id: string
        quantity: unknown
        allow_backorder?: boolean | null
      }>
      return found.flatMap((r): StockReservation[] =>
        r.line_item_id
          ? [
              {
                id: r.id,
                line_item_id: r.line_item_id,
                inventory_item_id: r.inventory_item_id,
                location_id: r.location_id,
                quantity: medusaNumber(r.quantity, `The quantity of reservation ${r.id}`),
                allow_backorder: r.allow_backorder === true,
              },
            ]
          : []
      )
    },

    requiredQuantities: async (variantId) => {
      const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "product_variant",
        filters: { id: variantId },
        fields: ["inventory_items.inventory_item_id", "inventory_items.required_quantity"],
      })
      const links = (data?.[0] as { inventory_items?: ({ inventory_item_id?: string; required_quantity?: number | null } | null)[] } | undefined)
        ?.inventory_items
      return (links ?? []).flatMap((link) =>
        link?.inventory_item_id
          ? [{ inventory_item_id: link.inventory_item_id, required_quantity: Number(link.required_quantity ?? 1) }]
          : []
      )
    },

    stockedQuantity: async (inventoryItemId, locationId) => {
      const level = await inventory().retrieveInventoryLevelByItemAndLocation(inventoryItemId, locationId)
      return medusaNumber(level.stocked_quantity, `The stocked quantity of ${inventoryItemId}`)
    },

    adjustStock: async (inventoryItemId, locationId, delta) => {
      await inventory().adjustInventory(inventoryItemId, locationId, delta)
    },

    setReservationQuantity: async (reservation, quantity, allowBackorder) => {
      await update(reservation.id, quantity, allowBackorder)
    },

    deleteReservation: async (reservationId) => {
      await inventory().deleteReservationItems([reservationId])
    },

    createReservation: async (reservation) => {
      const [created] = await inventory().createReservationItems([{ ...reservation, allow_backorder: true }])
      if (!reservation.allow_backorder) await inventory().updateReservationItems([{ id: created.id, allow_backorder: false }])
    },
  }
}
