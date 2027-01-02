import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules, RefundStatus } from "@medusajs/framework/utils"

import { capturedPartKey, REFUND_PAYMENT_KEY, REFUND_RECORD_KEY, stripeShareFactsOf } from "../../modules/stripe-capture/share"
import { ORDER_BUSINESS_STATUS_MODULE } from "../../modules/order-business-status"
import type OrderBusinessStatusModuleService from "../../modules/order-business-status/service"
import { isCalledOff } from "./called-off"
import { GIVEN_BACK_METADATA_KEY } from "./cancel-on-unsuccessful-close"
import {
  FAILED_REFUND_NOTES_KEY,
  PENDING_REFUNDS_KEY,
  lookedForFirst,
  toldPairs,
  reopenNote,
  settleNote,
  writtenOffAtStripe,
  type FailedRefundNote,
  type FailedRefundOperations,
  type RefundedPayment,
  type NoteRef,
  type PendingRefund,
  type SettleNoteInput,
  type StripeRefundView,
} from "./failed-refunds"
import { handSettledAmount } from "./hand-refund-mark"
import { orderPaymentLock } from "./order-payment/lock"
import { STRIPE_PROVIDER_API_VERSION, STRIPE_PROVIDER_ID } from "./stripe-config"
import { majorUnit } from "./stripe-settlement/feed"
import { createStripeReader, STRIPE_READ_TIMEOUT_MS } from "./stripe-settlement/reader"

const sum = (rows: any[] | undefined) => (rows ?? []).reduce((total: number, row: any) => total + Number(row?.amount ?? 0), 0)

/** A payment intent, read with `latest_charge.refunds`, as `findFailedRefunds` takes it. Throws on an answer it cannot trust. */
export const stripeRefundView = (body: any, paymentId: string, shared: boolean): StripeRefundView => {
  const charge = body?.latest_charge
  const refunds = charge?.refunds
  // more refunds than one page holds: half a list would call a good refund unknown
  if (!Array.isArray(refunds?.data) || refunds.has_more) throw new Error("Stripe gave no full refund list")
  const unit = (value: unknown) => {
    const amount = Number(value)
    if (value === null || value === undefined || !Number.isFinite(amount)) throw new Error("Stripe gave no amount")
    return majorUnit(amount, body.currency)
  }
  return {
    // a mixed cart's intent carries both orders' money: this payment's own part is on it by name
    taken: unit(shared ? (body.metadata?.[capturedPartKey(paymentId)] ?? 0) : body.amount_received),
    released: unit(charge.amount) - unit(charge.amount_captured),
    refunded: unit(charge.amount_refunded),
    refunds: refunds.data.map((refund: any) => ({
      id: String(refund.id),
      amount: unit(refund.amount),
      failed: refund.status === "failed" || refund.status === "canceled",
      // `requires_action`: the customer has something to do first; the money did not go either
      pending: refund.status === "pending" || refund.status === "requires_action",
      ...(typeof refund.pending_reason === "string" ? { reason: refund.pending_reason } : {}),
      createdAt: Number(refund.created) * 1000,
      payment: refund.metadata?.[REFUND_PAYMENT_KEY] ?? null,
      record: refund.metadata?.[REFUND_RECORD_KEY] ?? null,
    })),
  }
}

/** The payment module's generated writers that its types leave out. */
type RefundRecords = {
  updateRefunds(data: { id: string; status: RefundStatus }): Promise<unknown>
  softDeleteRefunds(ids: string[]): Promise<unknown>
  updatePaymentCollections(id: string, data: { refunded_amount: number }): Promise<unknown>
}

/** The failures noted on a live order's metadata. */
export const failedRefundNotesOf = (metadata: Record<string, unknown> | null | undefined): FailedRefundNote[] =>
  Array.isArray(metadata?.[FAILED_REFUND_NOTES_KEY]) ? (metadata[FAILED_REFUND_NOTES_KEY] as FailedRefundNote[]) : []

/** The refunds listed on an order's metadata as waiting at Stripe. */
export const pendingRefundsOf = (metadata: Record<string, unknown> | null | undefined): PendingRefund[] =>
  Array.isArray(metadata?.[PENDING_REFUNDS_KEY]) ? (metadata[PENDING_REFUNDS_KEY] as PendingRefund[]) : []

type Sql = { raw(sql: string, bindings: unknown[]): Promise<{ rows: any[] }> }

const ordersWithList = async (container: MedusaContainer, key: string) => {
  const { rows } = await (container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as unknown as Sql).raw(
    `SELECT id, display_id, metadata FROM "order" WHERE deleted_at IS NULL AND jsonb_typeof(metadata->?) = 'array' AND metadata->? <> '[]'::jsonb`,
    [key, key]
  )
  return rows.map((row) => ({
    order_id: String(row.id),
    display_id: row.display_id == null ? null : Number(row.display_id),
    metadata: row.metadata as Record<string, unknown>,
  }))
}

/** The orders with a failure noted, whatever their age. */
export const ordersWithFailedRefundNotes = async (container: MedusaContainer) =>
  (await ordersWithList(container, FAILED_REFUND_NOTES_KEY)).map(({ metadata, ...order }) => ({ ...order, notes: failedRefundNotesOf(metadata) }))

/** The orders with a refund listed as waiting at Stripe, whatever their age. */
export const ordersWithPendingRefunds = async (container: MedusaContainer) =>
  (await ordersWithList(container, PENDING_REFUNDS_KEY)).map(({ metadata, ...order }) => ({ ...order, pending: pendingRefundsOf(metadata) }))

/** The Medusa side of `checkFailedRefunds`. */
export const failedRefundOperations = (container: MedusaContainer): FailedRefundOperations => {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const paymentsOf = async (ids: string[]): Promise<RefundedPayment[]> => {
    if (!ids.length) return []
    const { data: payments } = await query.graph({
      entity: "payment",
      filters: { id: ids, provider_id: STRIPE_PROVIDER_ID },
      fields: ["id", "data", "payment_collection_id", "captures.amount", "refunds.id", "refunds.amount", "refunds.created_at"],
    })
    // the order is reached over the order <-> payment collection link
    const { data: collections } = await query.graph({
      entity: "payment_collection",
      filters: { id: payments.map((payment: any) => payment.payment_collection_id) },
      fields: ["id", "order.id", "order.metadata"],
    })
    const orderOf = new Map(collections.map((collection: any) => [collection.id, collection.order as { id?: string; metadata?: any } | undefined]))
    return payments.flatMap((payment: any): RefundedPayment[] => {
      const order = orderOf.get(payment.payment_collection_id)
      const orderId = order?.id
      const mark = order?.metadata?.[GIVEN_BACK_METADATA_KEY]
      const notes = failedRefundNotesOf(order?.metadata)
      const share = stripeShareFactsOf(payment.data)
      const intentId = share?.transactionId ?? payment.data?.id
      if (!orderId || typeof intentId !== "string") return []
      return [
        {
          id: payment.id,
          orderId,
          intentId,
          shared: !!share,
          outstanding: sum(payment.captures) - sum(payment.refunds),
          refunds: (payment.refunds ?? [])
            .filter(Boolean)
            .map((refund: any) => ({ id: refund.id, amount: Number(refund.amount), createdAt: new Date(refund.created_at).getTime() })),
          noted: notes.filter((note) => note.payment_id === payment.id).map((note) => note.refund_id),
          waiting: pendingRefundsOf(order?.metadata)
            .filter((row) => row.payment_id === payment.id)
            .map((row) => row.stripe_id),
          writtenOff: writtenOffAtStripe(mark, (payment.refunds ?? []).filter(Boolean)),
          first: lookedForFirst(mark, notes),
          told: toldPairs(mark, notes),
          handSettled: handSettledAmount(mark),
        },
      ]
    })
  }

  return {
    refundedSince: async (since) => {
      const { data } = await query.graph({ entity: "refund", filters: { created_at: { $gte: since } } as any, fields: ["id", "payment_id"] })
      const noted = (await ordersWithFailedRefundNotes(container)).flatMap((order) => order.notes.map((note) => note.payment_id))
      // one listed as waiting too, however old: nobody else takes it off the order (barracuda 89847)
      const waiting = (await ordersWithPendingRefunds(container)).flatMap((order) => order.pending.map((row) => row.payment_id))
      return paymentsOf([...new Set([...data.map((refund: any) => refund.payment_id as string), ...noted, ...waiting])])
    },

    load: async (paymentId) => (await paymentsOf([paymentId]))[0] ?? null,

    atStripe: async (payment) => {
      const key = process.env.STRIPE_API_KEY?.trim()
      if (!key) throw new Error("no Stripe key is set")
      const read = createStripeReader(key, fetch, STRIPE_READ_TIMEOUT_MS, STRIPE_PROVIDER_API_VERSION)
      const { status, body } = await read(`payment_intents/${payment.intentId}`, { expand: ["latest_charge.refunds"] })
      if (status !== 200) throw new Error(`Stripe answered ${status}`)
      return stripeRefundView(body, payment.id, payment.shared)
    },

    underPaymentLock: orderPaymentLock(container),

    loadOrder: async (orderId) => {
      const { data } = await query.graph({
        entity: "order",
        filters: { id: orderId },
        fields: [
          "id",
          "status",
          "metadata",
          "payment_collections.payments.captures.amount",
          "payment_collections.payments.refunds.id",
          "payment_collections.payments.refunds.amount",
        ],
      })
      const order = data?.[0] as any
      if (!order) return null
      const statuses = container.resolve<OrderBusinessStatusModuleService>(ORDER_BUSINESS_STATUS_MODULE)
      const [business] = (await statuses.listOrderBusinessStatusModels({ order_id: orderId })) as { status?: string }[]
      const payments = (order.payment_collections ?? []).flatMap((collection: any) => collection?.payments ?? []).filter(Boolean)
      return {
        calledOff: isCalledOff(order, business?.status ?? null),
        captured: payments.reduce((all: number, payment: any) => all + sum(payment.captures), 0),
        refunds: payments.flatMap((payment: any) =>
          (payment.refunds ?? []).filter(Boolean).map((refund: any) => ({ id: refund.id, amount: Number(refund.amount) }))
        ),
        mark: order.metadata?.[GIVEN_BACK_METADATA_KEY],
        notes: failedRefundNotesOf(order.metadata),
        pending: pendingRefundsOf(order.metadata),
      }
    },

    // only these keys go in: the order module merges them with the others
    writeOrder: async (orderId, { mark, notes, pending }) => {
      const metadata = {
        ...(mark ? { [GIVEN_BACK_METADATA_KEY]: mark } : {}),
        ...(notes ? { [FAILED_REFUND_NOTES_KEY]: notes } : {}),
        ...(pending ? { [PENDING_REFUNDS_KEY]: pending } : {}),
      }
      await container.resolve(Modules.ORDER).updateOrders([{ id: orderId, metadata }])
    },

    /*
      WHAT MEDUSA ITSELF DOES WHEN STRIPE REFUSES A REFUND AT ONCE (`refundPayment` of its payment module): the record becomes FAILED and is
      soft-deleted, and the collection's total no longer counts it. The order's own record of the refund goes too, or a refund made again from
      the shop would lower the order's total twice. THE REFUND RECORD GOES LAST: while it counts, the next round finds this refund again.

      THE TOTAL IS NOT SAFE FROM EVERYTHING: this runs under the order's payment lock, but a refund pressed in Medusa's own admin takes no such
      lock. One that is saved between the read and the write below is left out of `refunded_amount` until Medusa counts it again at the next
      refund; the refund records themselves stay right. It needs a refund on a called-off order in the same few milliseconds.
    */
    writeOff: async (payment, refund) => {
      const orders = container.resolve(Modules.ORDER)
      const transactions = await orders.listOrderTransactions({ reference: "refund", reference_id: refund.refundId } as any, { select: ["id"] })
      if (transactions.length) await orders.softDeleteOrderTransactions(transactions.map((row) => row.id))

      const { data: payments } = await query.graph({ entity: "payment", filters: { id: payment.id }, fields: ["id", "payment_collection_id"] })
      const collectionId = (payments[0] as any).payment_collection_id as string
      const { data: collections } = await query.graph({
        entity: "payment_collection",
        filters: { id: collectionId },
        fields: ["id", "payments.refunds.id", "payments.refunds.amount"],
      })
      const others = ((collections[0] as any).payments ?? [])
        .flatMap((row: any) => row?.refunds ?? [])
        .filter((row: any) => row && row.id !== refund.refundId)
      const records = container.resolve(Modules.PAYMENT) as unknown as RefundRecords
      await records.updatePaymentCollections(collectionId, { refunded_amount: sum(others) })
      await records.updateRefunds({ id: refund.refundId, status: RefundStatus.FAILED })
      await records.softDeleteRefunds([refund.refundId])
    },

    logError: (message) => container.resolve(ContainerRegistrationKeys.LOGGER).error(message),
  }
}

export type NoteChange = { status: "done" | "already" | "changed" | "not_found"; notes: FailedRefundNote[] }

/**
 * A PERSON SETTLES A NOTE, OR TAKES THAT BACK (card a8daad20). No money moves. Under the order's payment lock, on the note read inside it: the
 * daily round may be making a mark of the same note, and a settlement written beside it would be lost, the money asked for again.
 */
export const changeFailedRefundNote = async (
  container: MedusaContainer,
  orderId: string,
  change: { settle: SettleNoteInput } | { reopen: NoteRef },
  now: Date = new Date()
): Promise<NoteChange> => {
  const read = async () => {
    const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({ entity: "order", filters: { id: orderId }, fields: ["id", "metadata"] })
    return data?.[0] as { metadata?: Record<string, unknown> | null } | undefined
  }
  if (!(await read())) return { status: "not_found", notes: [] }
  return orderPaymentLock(container)(orderId, async () => {
    const notes = failedRefundNotesOf((await read())?.metadata)
    const next = "settle" in change ? settleNote(notes, change.settle, now) : reopenNote(notes, change.reopen)
    if (next === null) return { status: "changed", notes }
    if (next === "already") return { status: "already", notes }
    await failedRefundOperations(container).writeOrder(orderId, { notes: next })
    return { status: "done", notes: next }
  })
}
