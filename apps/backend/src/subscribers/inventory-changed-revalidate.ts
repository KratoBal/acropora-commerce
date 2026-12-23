import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import {
  INVENTORY_CHANGE_EVENTS,
  requestProductsRevalidate,
} from "../workflows/utils/storefront-revalidate"

/**
 * A stock level changed: the storefront's product cache is emptied, once a
 * burst of changes (FE-7 part 3; the pattern is the price subscriber's, #514).
 * The cached product and category pages carry availability, so without this a
 * sold-out product would stay buyable until the page's revalidate time ran
 * out. Without ACROPORA_STOREFRONT_URL and STOREFRONT_REVALIDATE_SECRET it
 * does nothing.
 */
export default async function inventoryChangedRevalidate({
  container,
}: SubscriberArgs<{ id: string }>) {
  requestProductsRevalidate("inventory-changed", () =>
    container.resolve(ContainerRegistrationKeys.LOGGER)
  )
}

export const config: SubscriberConfig = {
  event: [...INVENTORY_CHANGE_EVENTS],
}
