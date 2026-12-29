import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { refundPaymentWorkflow } from "@medusajs/medusa/core-flows"

import { GIFT_CARD_MODULE } from "../../modules/gift-card"
import type GiftCardModuleService from "../../modules/gift-card/service"
import { capturedPartKey, stripeShareFactsOf } from "../../modules/stripe-capture/share"
import { settledByHand } from "./called-off"
import { GIVEN_BACK_METADATA_KEY } from "./cancel-on-unsuccessful-close"
import { handSettledAmount, reopenedMark } from "./hand-refund-mark"
import type { MoneyAfterCancelOperations } from "./money-after-cancel"
import { CANCEL_REFUND_NOTE, CANCEL_REFUNDS_NOTED_KEY, type CancelOrderFacts, type OrderCancelOperations } from "./order-cancel-guard"
import { underPickupLock } from "./parent-cancel"
import { PICKUP_ORDER_METADATA_KEY } from "./split-completion"
import { STRIPE_PROVIDER_API_VERSION } from "./stripe-config"
import { majorUnit } from "./stripe-settlement/feed"
import { createStripeReader, STRIPE_READ_TIMEOUT_MS } from "./stripe-settlement/reader"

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
        settledByHand: settledByHand(order.metadata),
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

    /*
      WHAT STRIPE HAS, NOT WHAT IT GAVE BACK. `amount_refunded` also counts a hold's released rest (the note above), and so does
      `amount`, the whole hold: their difference is what is still here, and never more than what was taken. On a mixed cart's intent it
      is both orders' money together, so there it is only an upper bound; the provider checks each order's part on a refund.
    */
    atStripe: async (payment) => {
      const share = stripeShareFactsOf(payment.data)
      const key = process.env.STRIPE_API_KEY?.trim()
      if (!key) throw new Error("no Stripe key is set")
      const read = createStripeReader(key, fetch, STRIPE_READ_TIMEOUT_MS, STRIPE_PROVIDER_API_VERSION)
      const { status, body } = await read(`payment_intents/${share?.transactionId ?? payment.data?.id}`, {
        expand: ["latest_charge"],
      })
      if (status !== 200 || typeof body?.status !== "string") throw new Error(`Stripe answered ${status}`)
      if (body.status !== "succeeded") return { charged: 0, left: 0 }
      // a mixed cart's intent carries both orders' money: this payment's own part is on it by name
      const charged = Number(share ? (body.metadata?.[capturedPartKey(payment.id)] ?? 0) : body.amount_received)
      const here = Number(body.latest_charge?.amount) - Number(body.latest_charge?.amount_refunded)
      if (!Number.isFinite(charged) || !Number.isFinite(here)) throw new Error("Stripe gave no amount")
      return { charged: majorUnit(charged, body.currency), left: majorUnit(Math.min(charged, here), body.currency) }
    },

    bookCharge: async (paymentId, amount) => {
      await container.resolve(Modules.PAYMENT).capturePayment({ payment_id: paymentId, amount, captured_by: actorId, is_captured: true })
    },

    // only this key goes in: the order module merges it with the others (as `recordTransferRefund` does)
    markSentBackBefore: async (orderId) => {
      await container.resolve(Modules.ORDER).updateOrders([{ id: orderId, metadata: { [CANCEL_REFUNDS_NOTED_KEY]: true } }])
    },
  }
}

/** The Medusa side of `noteMoneyAfterCancel`: the guard's own reading, and the mark the OS reads. */
export const moneyAfterCancelOperations = (container: MedusaContainer, actorId: string | undefined): MoneyAfterCancelOperations => {
  const { load, atStripe, bookCharge } = orderCancelOperations(container, actorId)
  return {
    load,
    atStripe,
    bookCharge,
    markMoneyLeft: async (orderId, amount) => {
      const { data } = await container
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({ entity: "order", filters: { id: orderId }, fields: ["id", "metadata"] })
      const mark = (data?.[0] as { metadata?: Record<string, any> | null } | undefined)?.metadata?.[GIVEN_BACK_METADATA_KEY]
      // an amount that is there already may be settled by a person: it stays
      if (Number(mark?.captured_unrefunded) > 0) return
      const owed = amount - handSettledAmount(mark)
      if (!(owed > 0)) return
      // only this key goes in: the order module merges it with the others
      await container.resolve(Modules.ORDER).updateOrders([
        {
          id: orderId,
          metadata: { [GIVEN_BACK_METADATA_KEY]: reopenedMark(mark, owed, new Date()) },
        },
      ])
    },
    logError: (message) => container.resolve(ContainerRegistrationKeys.LOGGER).error(message),
  }
}
