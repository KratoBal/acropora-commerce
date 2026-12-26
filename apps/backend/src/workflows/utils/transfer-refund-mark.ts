import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { BANK_TRANSFER_PROVIDER_ID } from "../../modules/acropora-transfer"
import { ORDER_BUSINESS_STATUS_MODULE } from "../../modules/order-business-status"
import type OrderBusinessStatusModuleService from "../../modules/order-business-status/service"
import { isCalledOff, settledByHand } from "./called-off"
import { amountOf } from "./gift-card-credit"
import { cleanSettleText, SETTLED_BY_MAX } from "./manual-refund-settle"
import { CANCEL_REFUND_NOTE, CANCEL_REFUNDS_NOTED_KEY } from "./order-cancel-guard"
import { orderPaymentLock } from "./order-payment/lock"

/**
 * "VISSZAUTALTUK" (card 30372fb9): a called-off order whose bank transfer had come in gets the money back by a person's own
 * transfer. No provider moves it, and the cancellation books a refund record by itself, so nothing in the shop says whether it
 * was sent (see `order-refunds.ts`). This is the person's record of it: the amount, the day it was sent, who recorded it and
 * when. IT MOVES NO MONEY.
 *
 * The rules are narrow: only a called-off order (`isCalledOff`: canceled, or closed as unsuccessful; the latter is not canceled
 * when the parcel had left, card 33b57a00, and its business status is read from the shop's own table), only what was captured by
 * bank transfer (a gift card and a bank card part go back their own way), once, and not after the close's hand refund was settled
 * (`manual-refund-settle.ts`). The amount is the shop's: the caller sends the one it showed, and a different one is refused. A
 * second press answers the first record and writes nothing.
 */
export const TRANSFER_REFUND_METADATA_KEY = "acropora_transfer_refund"

export type TransferRefundMark = { amount: number; refunded_on: string; by: string; by_user_id: string; at: string }

export const transferRefundMarkOf = (metadata: Record<string, unknown> | null | undefined): TransferRefundMark | null => {
  const mark = metadata?.[TRANSFER_REFUND_METADATA_KEY] as Partial<TransferRefundMark> | null | undefined
  return mark && typeof mark.amount === "number" && mark.amount > 0 && typeof mark.refunded_on === "string"
    ? (mark as TransferRefundMark)
    : null
}

export type TransferRefundOrder = {
  status?: string | null
  metadata?: Record<string, unknown> | null
  payment_collections?:
    | ({
        payments?:
          | ({
              provider_id?: string | null
              captures?: ({ amount?: unknown } | null)[] | null
              refunds?: ({ amount?: unknown; note?: string | null } | null)[] | null
            } | null)[]
          | null
      } | null)[]
    | null
}

/**
 * What a person had already sent back of a canceled order's payment BEFORE the cancellation: the refunds beside the
 * cancellation's own booking (`CANCEL_REFUND_NOTE`). When all of it had gone back there is no such booking, and the order says
 * so (`CANCEL_REFUNDS_NOTED_KEY`). An order canceled before the note existed has neither: then the two cannot be told apart, and
 * nothing is claimed.
 */
export const refundedBeforeCancel = (
  refunds: readonly ({ amount?: unknown; note?: string | null } | null)[] | null | undefined,
  metadata: Record<string, unknown> | null | undefined
): number => {
  const rows = (refunds ?? []).filter((row) => !!row)
  if (metadata?.[CANCEL_REFUNDS_NOTED_KEY] !== true && !rows.some((row) => row?.note === CANCEL_REFUND_NOTE)) return 0
  return rows.filter((row) => row?.note !== CANCEL_REFUND_NOTE).reduce((total, row) => total + amountOf(row?.amount), 0)
}

/**
 * The refunds a person recorded on an order that was never canceled: every record but a cancellation's own booking, which a
 * cancellation that then failed may have left and which moved no transfer money.
 */
export const refundedByPerson = (
  refunds: readonly ({ amount?: unknown; note?: string | null } | null)[] | null | undefined
): number => (refunds ?? []).filter((row) => row?.note !== CANCEL_REFUND_NOTE).reduce((total, row) => total + amountOf(row?.amount), 0)

/**
 * HOW MUCH GOES BACK BY TRANSFER, the one rule of the record, the OS's page and the list: what came in by bank transfer and is
 * still here. From a canceled order, less what went back before the cancellation (card 422d87e9); from one closed as
 * unsuccessful without a cancellation, less what a person refunded. A returned parcel's shipping fee goes back too, as the
 * cancel mail says today (Balazs's open question, card 33b57a00): if it is kept, it is taken off here.
 */
export const owedByTransfer = (order: TransferRefundOrder): number =>
  Math.round(
    (order.payment_collections ?? [])
      .flatMap((collection) => collection?.payments ?? [])
      .filter((payment) => payment?.provider_id === BANK_TRANSFER_PROVIDER_ID)
      .reduce(
        (total, payment) =>
          total +
          (payment?.captures ?? []).reduce((sum, capture) => sum + amountOf(capture?.amount), 0) -
          (order.status === "canceled" ? refundedBeforeCancel(payment?.refunds, order.metadata) : refundedByPerson(payment?.refunds)),
        0
      )
  )

export type TransferRefundInput = { amount: number; refunded_on: string; by: string }

export type TransferRefundDecision =
  | { action: "record"; mark: TransferRefundMark }
  | { action: "already"; mark: TransferRefundMark }
  | { action: "not_called_off" }
  | { action: "settled_by_hand" }
  | { action: "nothing_received" }
  | { action: "amount_differs"; amount: number }
  | { action: "bad_day" }

const budapestDay = (date: Date): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Budapest" }).format(date)

/** A real calendar day, not after today in Budapest. */
const isPastOrToday = (day: string, now: Date): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const parsed = new Date(`${day}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day && day <= budapestDay(now)
}

export const decideTransferRefund = (
  order: TransferRefundOrder,
  /** The order's business status, null if it has none. */
  business: string | null,
  input: TransferRefundInput,
  /** The admin user who sent the request. */
  userId: string,
  now: Date
): TransferRefundDecision => {
  if (!isCalledOff(order, business)) return { action: "not_called_off" }
  const first = transferRefundMarkOf(order.metadata)
  if (first) return { action: "already", mark: first }
  if (settledByHand(order.metadata)) return { action: "settled_by_hand" }
  const received = owedByTransfer(order)
  if (!(received > 0)) return { action: "nothing_received" }
  if (input.amount !== received) return { action: "amount_differs", amount: received }
  if (!isPastOrToday(input.refunded_on, now)) return { action: "bad_day" }
  const by = cleanSettleText(input.by, SETTLED_BY_MAX) ?? "Acropora OS"
  const mark = { amount: received, refunded_on: input.refunded_on, by, by_user_id: userId, at: now.toISOString() }
  return { action: "record", mark }
}

/**
 * What the OS shows before the press (card 30372fb9): the amount that came in by transfer, the record if there is one, and
 * whether one can be made. The amount is the same the record is checked against.
 */
export type TransferRefundState = { recordable: boolean; amount: number; record: TransferRefundMark | null }

export const transferRefundStateOf = (order: TransferRefundOrder, business: string | null): TransferRefundState => {
  const record = transferRefundMarkOf(order.metadata)
  // once recorded, the amount is the record's: that is what was sent. A hand refund settled on the close leaves nothing to send
  const amount = record?.amount ?? (settledByHand(order.metadata) ? 0 : owedByTransfer(order))
  return { recordable: isCalledOff(order, business) && !record && amount > 0, amount, record }
}

const ORDER_FIELDS = [
  "id",
  "status",
  "metadata",
  "payment_collections.payments.provider_id",
  "payment_collections.payments.captures.amount",
  "payment_collections.payments.refunds.amount",
  "payment_collections.payments.refunds.note",
]

const loadOrder = async (
  container: MedusaContainer,
  orderId: string
): Promise<{ order: TransferRefundOrder; business: string | null } | null> => {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({ entity: "order", filters: { id: orderId }, fields: ORDER_FIELDS })
  const order = data?.[0] as TransferRefundOrder | undefined
  if (!order) return null
  const statuses = container.resolve<OrderBusinessStatusModuleService>(ORDER_BUSINESS_STATUS_MODULE)
  const [row] = (await statuses.listOrderBusinessStatusModels({ order_id: orderId })) as { status?: string }[]
  return { order, business: row?.status ?? null }
}

/** The read side: `null` when there is no such order. */
export const readTransferRefund = async (
  container: MedusaContainer,
  orderId: string
): Promise<TransferRefundState | null> => {
  const loaded = await loadOrder(container, orderId)
  return loaded ? transferRefundStateOf(loaded.order, loaded.business) : null
}

export type TransferRefundResult =
  | { status: "recorded" | "already"; mark: TransferRefundMark }
  | { status: "not_found" | "not_called_off" | "settled_by_hand" | "nothing_received" | "bad_day" }
  | { status: "amount_differs"; amount: number }

/**
 * The write, under the order's payment lock, so two presses write one record. THROUGH THE ORDER MODULE, NOT THE UPDATE
 * WORKFLOW: `updateOrderWorkflow` refuses a canceled order, and this writes to canceled orders. Only the mark's own key goes
 * in, the module merges it with the others.
 */
export const recordTransferRefund = async (
  container: MedusaContainer,
  orderId: string,
  input: TransferRefundInput,
  /** The admin user, kept on the mark. */
  userId: string,
  now: Date = new Date()
): Promise<TransferRefundResult> =>
  orderPaymentLock(container)(orderId, async () => {
    const loaded = await loadOrder(container, orderId)
    if (!loaded) return { status: "not_found" }
    const decision = decideTransferRefund(loaded.order, loaded.business, input, userId, now)
    if (decision.action === "amount_differs") return { status: "amount_differs", amount: decision.amount }
    if (decision.action === "already") return { status: "already", mark: decision.mark }
    if (decision.action !== "record") return { status: decision.action }
    await container
      .resolve(Modules.ORDER)
      .updateOrders([{ id: orderId, metadata: { [TRANSFER_REFUND_METADATA_KEY]: decision.mark } }])
    return { status: "recorded", mark: decision.mark }
  })
