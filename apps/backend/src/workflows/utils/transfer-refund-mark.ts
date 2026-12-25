import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { updateOrderWorkflow } from "@medusajs/medusa/core-flows"

import { BANK_TRANSFER_PROVIDER_ID } from "../../modules/acropora-transfer"
import { ORDER_BUSINESS_STATUS_MODULE } from "../../modules/order-business-status"
import type OrderBusinessStatusModuleService from "../../modules/order-business-status/service"
import { cleanSettleText, SETTLED_BY_MAX } from "./manual-refund-settle"
import { orderPaymentLock } from "./order-payment/lock"

/**
 * "VISSZAUTALTUK" (card 30372fb9): a canceled order whose bank transfer had come in gets the money back by a person's own
 * transfer. No provider moves it, and the cancellation books a refund record by itself, so nothing in the shop says whether it
 * was sent (see `order-refunds.ts`). This is the person's record of it: the amount, the day it was sent, who recorded it and
 * when. IT MOVES NO MONEY.
 *
 * The rules are narrow: only a canceled order (the unsuccessful close has its own settle, `manual-refund-settle.ts`), only what
 * was captured by bank transfer (a gift card and a bank card part go back their own way), once. The amount is the shop's: the
 * caller sends the one it showed, and a different one is refused. A second press answers the first record and writes nothing.
 */
export const TRANSFER_REFUND_METADATA_KEY = "acropora_transfer_refund"

export type TransferRefundMark = { amount: number; refunded_on: string; by: string; at: string }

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
    | ({ payments?: ({ provider_id?: string | null; captures?: ({ amount?: unknown } | null)[] | null } | null)[] | null } | null)[]
    | null
}

/** What came in by bank transfer: the captured amount of the order's transfer payments. */
export const capturedByTransfer = (order: TransferRefundOrder): number =>
  Math.round(
    (order.payment_collections ?? [])
      .flatMap((collection) => collection?.payments ?? [])
      .filter((payment) => payment?.provider_id === BANK_TRANSFER_PROVIDER_ID)
      .flatMap((payment) => payment?.captures ?? [])
      .reduce((total, capture) => total + Number(capture?.amount ?? 0), 0)
  )

export type TransferRefundInput = { amount: number; refunded_on: string; by: string }

export type TransferRefundDecision =
  | { action: "record"; mark: TransferRefundMark }
  | { action: "already"; mark: TransferRefundMark }
  | { action: "not_canceled" }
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
  business: string | null,
  input: TransferRefundInput,
  now: Date
): TransferRefundDecision => {
  if (order.status !== "canceled" || business === "closed_unsuccessfully") return { action: "not_canceled" }
  const first = transferRefundMarkOf(order.metadata)
  if (first) return { action: "already", mark: first }
  const received = capturedByTransfer(order)
  if (!(received > 0)) return { action: "nothing_received" }
  if (input.amount !== received) return { action: "amount_differs", amount: received }
  if (!isPastOrToday(input.refunded_on, now)) return { action: "bad_day" }
  const by = cleanSettleText(input.by, SETTLED_BY_MAX) ?? "Acropora OS"
  return { action: "record", mark: { amount: received, refunded_on: input.refunded_on, by, at: now.toISOString() } }
}

const businessStatusOf = async (container: MedusaContainer, orderId: string): Promise<string | null> => {
  try {
    const { status } = await container
      .resolve<OrderBusinessStatusModuleService>(ORDER_BUSINESS_STATUS_MODULE)
      .retrieveOrderBusinessStatusForOrder(orderId)
    return String(status.status)
  } catch (error) {
    if (error instanceof MedusaError && error.type === MedusaError.Types.NOT_FOUND) return null
    throw error
  }
}

export type TransferRefundResult =
  | { status: "recorded" | "already"; mark: TransferRefundMark }
  | { status: "not_found" | "not_canceled" | "nothing_received" | "bad_day" }
  | { status: "amount_differs"; amount: number }

/** The write, under the order's payment lock, so two presses write one record. Only the mark's own key goes to Medusa. */
export const recordTransferRefund = async (
  container: MedusaContainer,
  orderId: string,
  input: TransferRefundInput,
  /** The admin user: Medusa records the change under this id. */
  userId: string,
  now: Date = new Date()
): Promise<TransferRefundResult> =>
  orderPaymentLock(container)(orderId, async () => {
    const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "order",
      filters: { id: orderId },
      fields: [
        "id",
        "status",
        "metadata",
        "payment_collections.payments.provider_id",
        "payment_collections.payments.captures.amount",
      ],
    })
    const order = data?.[0] as TransferRefundOrder | undefined
    if (!order) return { status: "not_found" }
    const decision = decideTransferRefund(order, await businessStatusOf(container, orderId), input, now)
    if (decision.action === "amount_differs") return { status: "amount_differs", amount: decision.amount }
    if (decision.action === "already") return { status: "already", mark: decision.mark }
    if (decision.action !== "record") return { status: decision.action }
    await updateOrderWorkflow(container).run({
      input: { id: orderId, metadata: { [TRANSFER_REFUND_METADATA_KEY]: decision.mark }, user_id: userId },
    })
    return { status: "recorded", mark: decision.mark }
  })
