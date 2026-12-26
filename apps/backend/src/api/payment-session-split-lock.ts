import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import type * as Operations from "../workflows/utils/split-completion-operations"
import { resolveShippingOptionRoleBindings } from "../workflows/utils/shipping-option-roles"
import {
  rejoinSharedSplitUnderLock,
  SPLIT_LOCK_KEY,
} from "../workflows/utils/split-completion"

/**
 * THE STOREFRONT'S OTHER WAY TO CHANGE THE PAYMENT. Medusa's payment-sessions
 * route drops the cart's session for a new one, and knows nothing of the split:
 *
 * - back from the bank page of a shared card payment, choosing cash on delivery
 *   left the live animal on the pickup cart, out of sight, and the order was
 *   made without it (measured on the test shop, t-20261226-vegyes-vissza). The
 *   pickup lines come back first, so the new session is for the whole cart;
 * - it holds the cart's lock, not the split's, so a change could land between
 *   `complete-split` comparing the payment and completing the cart (card
 *   b3ac8a37). It runs under the split's lock too, taken in the same order as
 *   the split takes them (split, then cart).
 */
export const paymentSessionUnderSplitLock = async (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "payment_collection",
    filters: { id: req.params.id },
    fields: ["id", "cart.id"],
  })
  const cartId = (data?.[0] as any)?.cart?.id as string | undefined
  if (!cartId) {
    next()
    return
  }

  const storePickup = resolveShippingOptionRoleBindings().find(
    (binding) => binding.env === "ACROPORA_SO_PICKUP"
  )

  let passed = false
  try {
    await req.scope.resolve(Modules.LOCKING).execute(
      SPLIT_LOCK_KEY(cartId),
      async () => {
        // no pickup option, no split to undo
        if (storePickup) {
          // loaded here: the middleware list must not pull the workflows in with it
          const { splitCompletionOperations } =
            require("../workflows/utils/split-completion-operations") as typeof Operations
          await rejoinSharedSplitUnderLock(
            cartId,
            splitCompletionOperations(req.scope, { storePickupOptionId: storePickup.id })
          )
        }
        await new Promise<void>((resolve) => {
          // the client may have gone while the lock was waited for
          if (res.destroyed) return resolve()
          passed = true
          res.once("finish", () => resolve())
          res.once("close", () => resolve())
          next()
        })
      },
      { timeout: 60 }
    )
  } catch (error) {
    // after `next()` the request is the route's to answer
    if (!passed) next(error)
  }
}
