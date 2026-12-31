import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { GIFT_CARD_MODULE } from "../modules/gift-card"
import type GiftCardModuleService from "../modules/gift-card/service"
import { errorText } from "../workflows/utils/error-text"

/**
 * THE GIFT CARD A CANCELLED ORDER SOLD IS TAKEN BACK ONCE MORE, AFTER THE CANCELLATION (card 2f06b6cb). The guard before the cancel
 * (`prepareOrderCancel`) already did it, but an order canceled within its first two minutes has no purchase row yet: the guard finds
 * nothing, and the job can record the order, issue the card and mail its code while the cancel is still running. From here on it
 * cannot: the order is canceled, and the job asks that right before it issues.
 *
 * It listens to the event, so the admin's cancel and the unsuccessful close are both covered. A repeat changes nothing.
 *
 * A failure, and a card somebody already paid with (its order's money is back by now), is logged, not thrown: the cancellation itself
 * stands; the log names the order and the card, so it can be settled by hand.
 */
export default async function orderCanceledSoldGiftCard({ event, container }: SubscriberArgs<{ id: string }>) {
  const orderId = event.data?.id
  if (!orderId) return
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  try {
    const recall = await container
      .resolve<GiftCardModuleService>(GIFT_CARD_MODULE)
      .recallPurchasedGiftCard(orderId, "after_cancel")
    if (recall.action === "recalled") {
      logger.info(`Order ${orderId} cancelled: the gift card it sold ${recall.card_disabled ? "is switched off" : "will not be issued"}.`)
    } else if (recall.action === "spent") {
      logger.error(
        `Order ${orderId} cancelled, but the gift card it sold (…${recall.code_last4}) had already paid ${recall.spent} Ft. The card is switched off now; settle that amount with the buyer by hand.`
      )
    }
  } catch (error) {
    logger.error(
      `Order ${orderId} cancelled, but a gift card it sold may still pay, it could not be switched off: ${
        errorText(error)
      }. Switch it off by hand.`
    )
  }
}

export const config: SubscriberConfig = {
  event: "order.canceled",
}
