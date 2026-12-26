import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"

import { isLockTimeout } from "./cart-hold"
import {
  PARENT_CANCEL_METADATA_KEY,
  PICKUP_CART_METADATA_KEY,
  SPLIT_LOCK_KEY,
} from "./split-completion"

/**
 * A CANCELED SHIPPED ORDER GETS NO PICKUP ORDER (card 44a49325). Medusa's cancel
 * takes no lock, and the pickup order of a mixed cart is made under the split's
 * lock (`completeSplitCart`: the route, the subscriber and the retry job). So the
 * cancel's guard takes that lock and, inside it, writes the time on the shipped
 * cart: a completion waiting for the lock finds the mark and makes no order; one
 * that held the lock first has made it by the time the guard looks, and the
 * guard sees its live payment.
 */
export type UnderPickupLock = <T>(
  orderId: string,
  job: (announceCancel: () => Promise<void>) => Promise<T>
) => Promise<T>

/** Runs the job alone with the pickup completion of this order's cart; an ordinary order just runs it. */
export const underPickupLock =
  (container: MedusaContainer): UnderPickupLock =>
  async (orderId, job) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    type CartRow = { id?: string; metadata?: Record<string, unknown> | null } | undefined
    const load = async (): Promise<CartRow> => {
      const { data } = await query.graph({
        entity: "order_cart",
        filters: { order_id: orderId },
        fields: ["cart.id", "cart.metadata"],
      })
      return (data?.[0] as { cart?: CartRow } | undefined)?.cart
    }
    const cart = await load()
    const cartId = cart?.id
    if (!cartId || typeof cart.metadata?.[PICKUP_CART_METADATA_KEY] !== "string") {
      return job(async () => {})
    }
    const announceCancel = async () => {
      const metadata = (await load())?.metadata ?? {}
      await container.resolve(Modules.CART).updateCarts(cartId, {
        metadata: { ...metadata, [PARENT_CANCEL_METADATA_KEY]: new Date().toISOString() },
      })
    }
    try {
      return await container
        .resolve(Modules.LOCKING)
        .execute(SPLIT_LOCK_KEY(cartId), () => job(announceCancel), { timeout: 60 })
    } catch (error) {
      if (isLockTimeout(error))
        throw new MedusaError(
          MedusaError.Types.CONFLICT,
          "A rendelés bolti átvételes része éppen készül: várj egy percet, és próbáld újra."
        )
      throw error
    }
  }
