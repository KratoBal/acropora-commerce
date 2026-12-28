import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { refundPaymentWorkflow } from "@medusajs/medusa/core-flows"

import { GIFT_CARD_MODULE } from "../../modules/gift-card"
import type GiftCardModuleService from "../../modules/gift-card/service"
import { CANCEL_REFUND_NOTE, CANCEL_REFUNDS_NOTED_KEY, type CancelOrderFacts, type OrderCancelOperations } from "./order-cancel-guard"
import { underPickupLock } from "./parent-cancel"
import { PICKUP_ORDER_METADATA_KEY } from "./split-completion"

const sum = (rows: any[] | undefined) =>
  (rows ?? []).reduce((total: number, row: any) => total + Number(row?.amount ?? 0), 0)

/** The Medusa side of `prepareOrderCancel`. */
export const orderCancelOperations = (
  container: MedusaContainer,
  actorId: string | undefined
): OrderCancelOperations => {
  const paymentsOf = (order: any) =>
    (order?.payment_collections ?? []).flatMap((collection: any) =>
      (collection?.payments ?? []).filter(Boolean)
    )

  return {
    underPickupLock: underPickupLock(container),

    recallGiftCard: (orderId) => container.resolve<GiftCardModuleService>(GIFT_CARD_MODULE).recallPurchasedGiftCard(orderId),

    load: async (orderId): Promise<CancelOrderFacts | null> => {
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const fields = [
        "id",
        "status",
        "metadata",
        "fulfillments.canceled_at",
        "payment_collections.payments.id",
        "payment_collections.payments.data",
        "payment_collections.payments.canceled_at",
        "payment_collections.payments.captures.amount",
        "payment_collections.payments.refunds.amount",
      ]
      const { data } = await query.graph({ entity: "order", filters: { id: orderId }, fields })
      const order = data?.[0] as any
      if (!order) return null

      const pickupId = order.metadata?.[PICKUP_ORDER_METADATA_KEY]
      let pickupPaymentLive = false
      if (typeof pickupId === "string" && pickupId) {
        const { data: pickups } = await query.graph({
          entity: "order",
          filters: { id: pickupId },
          fields: ["id", "payment_collections.payments.canceled_at"],
        })
        pickupPaymentLive = paymentsOf(pickups?.[0]).some((payment: any) => !payment.canceled_at)
      }

      return {
        id: order.id,
        status: order.status,
        openFulfillments: (order.fulfillments ?? []).filter((f: any) => f && !f.canceled_at).length,
        pickupPaymentLive,
        payments: paymentsOf(order).map((payment: any) => {
          const captured = sum(payment.captures)
          return {
            id: payment.id,
            captured,
            /*
              REFUNDS ARE READ FROM MEDUSA'S RECORDS ONLY (acrobot 26265). Never
              from Stripe's refund list or a charge's `amount_refunded`: a
              capture smaller than the hold releases the rest as a Stripe REFUND
              object (stage #36: re_...1fcLSKAV, 4 000 Ft, never taken), which
              there reads like money paid back.
            */
            outstanding: captured - sum(payment.refunds),
            canceled: !!payment.canceled_at,
            data: payment.data ?? null,
          }
        }),
      }
    },

    refund: async (paymentId, amount) => {
      await refundPaymentWorkflow(container).run({
        input: { payment_id: paymentId, amount, created_by: actorId, note: CANCEL_REFUND_NOTE },
      })
    },

    // only this key goes in: the order module merges it with the others (as `recordTransferRefund` does)
    markSentBackBefore: async (orderId) => {
      await container.resolve(Modules.ORDER).updateOrders([{ id: orderId, metadata: { [CANCEL_REFUNDS_NOTED_KEY]: true } }])
    },
  }
}
