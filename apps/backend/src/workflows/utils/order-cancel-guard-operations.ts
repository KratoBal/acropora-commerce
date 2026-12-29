import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { refundPaymentWorkflow } from "@medusajs/medusa/core-flows"

import { GIFT_CARD_MODULE } from "../../modules/gift-card"
import type GiftCardModuleService from "../../modules/gift-card/service"
import { capturedPartKey, stripeShareFactsOf } from "../../modules/stripe-capture/share"
import { GIVEN_BACK_METADATA_KEY } from "./cancel-on-unsuccessful-close"
import type { MoneyAfterCancelOperations } from "./money-after-cancel"
import { CANCEL_REFUND_NOTE, CANCEL_REFUNDS_NOTED_KEY, type CancelOrderFacts, type CancelPayment, type OrderCancelOperations } from "./order-cancel-guard"
import { underPickupLock } from "./parent-cancel"
import { PICKUP_ORDER_METADATA_KEY } from "./split-completion"
import { majorUnit } from "./stripe-settlement/feed"
import { createStripeReader, type StripeQuery } from "./stripe-settlement/reader"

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
        "payment_collections.payments.provider_id",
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
            provider_id: payment.provider_id ?? null,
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

/** The Medusa side of `settleMoneyAfterCancel`: the guard's own reading and refund, the release, and the mark the OS reads. */
export const moneyAfterCancelOperations = (container: MedusaContainer, actorId: string | undefined): MoneyAfterCancelOperations => {
  const { load, refund } = orderCancelOperations(container, actorId)
  const readIntent = async (payment: CancelPayment, query?: StripeQuery) => {
    const key = process.env.STRIPE_API_KEY?.trim()
    if (!key) throw new Error("no Stripe key is set")
    const id = stripeShareFactsOf(payment.data)?.transactionId ?? payment.data?.id
    const { status, body } = await createStripeReader(key)(`payment_intents/${id}`, query)
    if (status !== 200 || typeof body?.status !== "string") throw new Error(`Stripe answered ${status}`)
    return body
  }
  return {
    load,
    refund,
    releaseHold: async (paymentId) => {
      await container.resolve(Modules.PAYMENT).cancelPayment(paymentId)
    },
    chargedAtStripe: async (payment) => {
      const share = stripeShareFactsOf(payment.data)
      const body = await readIntent(payment)
      if (body.status !== "succeeded") return 0
      // a mixed cart's intent carries both orders' money: this payment's own part is on it by name
      const units = Number(share ? (body.metadata?.[capturedPartKey(payment.id)] ?? 0) : body.amount_received)
      if (!Number.isFinite(units)) throw new Error("Stripe gave no amount")
      return majorUnit(units, body.currency)
    },
    // `refunded` is true only when the WHOLE charge is back; `amount_refunded` alone also counts a hold's released rest
    backAtStripe: async (payment) => (await readIntent(payment, { expand: ["latest_charge"] })).latest_charge?.refunded === true,
    bookCharge: async (paymentId, amount) => {
      await container.resolve(Modules.PAYMENT).capturePayment({ payment_id: paymentId, amount, captured_by: actorId, is_captured: true })
    },
    markMoneyLeft: async (orderId, amount) => {
      const { data } = await container
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({ entity: "order", filters: { id: orderId }, fields: ["id", "metadata"] })
      const mark = (data?.[0] as { metadata?: Record<string, any> | null } | undefined)?.metadata?.[GIVEN_BACK_METADATA_KEY]
      // an amount that is there already may be settled by a person: it stays
      if (Number(mark?.captured_unrefunded) > 0) return
      // only this key goes in: the order module merges it with the others
      await container.resolve(Modules.ORDER).updateOrders([
        {
          id: orderId,
          metadata: { [GIVEN_BACK_METADATA_KEY]: { credit_lines: 0, ...mark, captured_unrefunded: amount, at: new Date().toISOString() } },
        },
      ])
    },
    logError: (message) => container.resolve(ContainerRegistrationKeys.LOGGER).error(message),
  }
}
