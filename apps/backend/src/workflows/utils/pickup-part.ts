import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { PICKUP_CART_METADATA_KEY } from "./split-completion"

/**
 * DOES THIS CART HAVE A PICKUP PART, for what the checkout offers (the payment
 * list, and the same check where the order is placed): lines that will split,
 * or a linked pickup cart that still holds something.
 *
 * AN EMPTIED, STILL LINKED PICKUP CART IS NOT ONE (card 2dbd6e5f): the leftover
 * of a refused placement, after which the customer dropped the pickup item.
 * The placement unlinks it (`dropEmptiedPickupLink`); until then it must not
 * narrow the payment list. A linked cart that cannot be read counts as a part.
 */
export const hasPickupPart = async (
  container: { resolve: (key: string) => any },
  metadata: Record<string, unknown> | null | undefined,
  splitLineIds: string[] | null | undefined
): Promise<boolean> => {
  if (splitLineIds?.length) return true
  const pickupId = metadata?.[PICKUP_CART_METADATA_KEY]
  if (typeof pickupId !== "string" || !pickupId) return false
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({ entity: "cart", filters: { id: pickupId }, fields: ["id", "completed_at", "items.id"] })
  const pickup = data?.[0] as { completed_at?: unknown; items?: unknown[] | null } | undefined
  return !pickup || !!pickup.completed_at || !!pickup.items?.length
}
