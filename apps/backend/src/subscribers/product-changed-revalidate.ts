import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import {
  PRODUCT_CHANGE_EVENTS,
  requestProductsRevalidate,
} from "../workflows/utils/storefront-revalidate"

/**
 * A product or variant changed: the storefront's product cache is emptied,
 * once a burst of changes (the reasoning is in `storefront-revalidate.ts`). A
 * projection run writes many products; the burst turns them into one call.
 * Without ACROPORA_STOREFRONT_URL and STOREFRONT_REVALIDATE_SECRET it does
 * nothing.
 */
export default async function productChangedRevalidate({
  container,
}: SubscriberArgs<{ id: string }>) {
  requestProductsRevalidate("product-changed", () =>
    container.resolve(ContainerRegistrationKeys.LOGGER)
  )
}

export const config: SubscriberConfig = {
  event: [...PRODUCT_CHANGE_EVENTS],
}
