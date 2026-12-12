import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { giftCardRunOperations } from "../workflows/utils/gift-card-purchase-operations"
import { runGiftCardPurchases } from "../workflows/utils/gift-card-purchase-run"

/**
 * THE GIFT CARDS BOUGHT IN THE SHOP, EVERY TWO MINUTES (card fc2b3d19, slice S2): records the new gift-card orders, captures their
 * payment, confirms to the buyer, issues and mails each card at its time. See `runGiftCardPurchases`. A failure is logged with its
 * purchase and step; the code never is.
 */
export default async function giftCardPurchasesJob(container: MedusaContainer) {
  const report = await runGiftCardPurchases(giftCardRunOperations(container))
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  if (report.recorded || report.captured || report.sent || report.voided.length) {
    logger.info(
      `Gift card purchases: recorded ${report.recorded}, captured ${report.captured}, sent ${report.sent}, void ${report.voided.join(",") || 0}`
    )
  }
  if (report.held) {
    logger.info(`Gift card purchases: ${report.held} waiting, the job may not capture here (no Stripe test key, gift cards not live)`)
  }
  for (const failure of report.failed) {
    logger.warn(`Gift card purchase ${failure.id}, ${failure.step}: ${failure.error}`)
  }
}

export const config = {
  name: "gift-card-purchases",
  schedule: "*/2 * * * *",
}
