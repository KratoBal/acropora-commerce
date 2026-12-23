import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import {
  PRICE_CHANGE_EVENTS,
  requestProductsRevalidate,
} from "../workflows/utils/storefront-revalidate"

/**
 * A price changed: the storefront's product cache is emptied, once a burst of
 * changes (card 2d22116c; the reasoning is in `storefront-revalidate.ts`).
 * Without ACROPORA_STOREFRONT_URL and STOREFRONT_REVALIDATE_SECRET it does
 * nothing.
 */
export default async function priceChangedRevalidate({
  container,
}: SubscriberArgs<{ id: string }>) {
  requestProductsRevalidate("price-changed", () =>
    container.resolve(ContainerRegistrationKeys.LOGGER)
  )
}

export const config: SubscriberConfig = {
  event: [...PRICE_CHANGE_EVENTS],
}
