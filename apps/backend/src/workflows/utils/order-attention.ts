import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { closedWithLivePickup, type LivePickup } from "./closed-with-live-pickup"
import type { FailedRefundNote, PendingRefund } from "./failed-refunds"
import { ordersWithFailedRefundNotes, ordersWithPendingRefunds } from "./failed-refunds-operations"
import {
  ALERT_AFTER_MINUTES,
  pickupRetryOperations,
  type RetryStopped,
  type StuckPickup,
} from "./pickup-retry"

/**
 * THE ORDERS THAT NEED SOMEONE'S EYES (commerce-audit-p1, P1/6): the OS reads
 * this list and shows it where the shop works (acrobot, 2026-10-27 15:01: "an
 * entry in the OS, followable on the control panel; the log line stays beside
 * it"). The OS pulls from Medusa and has no push channel from here, so the
 * list is a read, not a notification.
 *
 * FOUR KINDS, only reported, nothing is done or closed:
 *
 * - `pickup_missing`: a mixed cart's shipped order exists, its pickup
 *   (live-animal) order does not, for at least `ALERT_AFTER_MINUTES` after the
 *   shipped cart was completed. The `pickup-retry` job keeps trying every ten
 *   minutes; this is the entry for the person who can look (the same threshold
 *   as its ERROR log line).
 * - `closed_pickup_live`: a mixed cart's shipped order is closed as
 *   unsuccessful, its pickup order is still alive and either unpaid by the
 *   shared card or made after the close (`closed-with-live-pickup.ts`);
 *   listed for `CLOSED_LOOK_BACK_DAYS` after the close, or until the pickup
 *   order is closed or canceled.
 * - `card_refund_sent_back`: a LIVE order whose card refund the bank sent back
 *   (`failed-refunds.ts`): the customer did not get the money, and nothing on
 *   the order changed. A person sends it, NOT by a second refund in the shop
 *   admin: one started in Stripe's dashboard, or by bank transfer when the card
 *   paid a mixed cart (`shared`). `covered`: money sent back by hand hides
 *   whether the customer has it, on a live or a called-off order. Listed until
 *   Stripe shows it put right or a person settles the note; no day ends it
 *   (card a8daad20).
 * - `card_refund_pending`: a card refund that waits at Stripe since yesterday or longer (card 2525e000), live or called-off order. Its balance
 *   has to be topped up; money sent by hand would reach the customer a second time. The daily round ends it, no person does.
 *
 * WHY NOT THE UNPAID BANK-TRANSFER ORDERS (audit F3), which an earlier version
 * of this file also listed: the OS already tracks the proforma's own 8-day
 * deadline per order (`WEBSHOP_PROFORMA_DUE_DAYS`, `webshopProformaExpired`) and
 * flags "Lejárt díjbekérő" on its order list. This backend does not know when
 * the OS issued the proforma, so counting from the order date would flag an
 * order whose proforma was issued on day 9 and is valid until day 17, in
 * conflict with the OS. The system never closes a live order by itself
 * (acrobot, 2026-10-27 15:01, decision (b)); the one gap left is an order whose
 * proforma was never issued, and that is the OS's data, not this backend's.
 */
export type AttentionItem = {
  kind: "pickup_missing" | "closed_pickup_live" | "card_refund_sent_back" | "card_refund_pending"
  /** The shipped order that exists; null if the cart's order cannot be found. */
  order_id: string | null
  display_id: number | null
  /** Null on the two card refund kinds: that order needs no pair. */
  parent_cart_id: string | null
  pickup_cart_id: string | null
  since: string
  minutes: number
  /**
   * A person stopped the retry for this cart (`POST /admin/order-attention/
   * pickup-skip`). The entry stays: the card may still be held for the missing
   * order, and releasing or refunding it is a person's decision.
   */
  retry_stopped: RetryStopped | null
  /**
   * The shipped order was canceled or closed as unsuccessful: no pickup order
   * is coming, and the entry stays only because money is still on it.
   */
  parent_canceled: boolean
  /** `closed_pickup_live` only: the live pickup order. */
  pickup_order?: { order_id: string; display_id: number | null }
  /** `closed_pickup_live` only: paid together by card, and nothing was taken. */
  card_unpaid?: boolean
  /** `card_refund_sent_back` only. */
  card_refund?: { amount: number; stripe_refund_id: string; shared: boolean; refund_id: string; covered?: boolean }
  /** `card_refund_pending` only. `reason`: Stripe's own word, when it gives one. */
  pending_refund?: { amount: number; stripe_refund_id: string; shared: boolean; refund_id: string | null; reason?: string }
}

export type AttentionOperations = {
  stuckPickups(since: Date): Promise<StuckPickup[]>
  /** The shipped order a cart became, or null. */
  orderOfCart(cartId: string): Promise<{ order_id: string; display_id: number | null } | null>
  closedWithLivePickup(since: Date): Promise<LivePickup[]>
  failedRefunds(): Promise<{ order_id: string; display_id: number | null; notes: FailedRefundNote[] }[]>
  pendingRefunds(): Promise<{ order_id: string; display_id: number | null; pending: PendingRefund[] }[]>
}

/** How long after the close the pair is listed; after this the pickup order is only on the OS's order list. */
export const CLOSED_LOOK_BACK_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000
const MINUTE_MS = 60 * 1000
/** From its second day on (acrobot 89849): what is to be done does not change by waiting, and the customer was told the money is coming. */
export const PENDING_REFUND_ALERT_AFTER_MINUTES = 24 * 60

export const computeAttention = async (
  ops: AttentionOperations,
  now: Date = new Date()
): Promise<AttentionItem[]> => {
  const items: AttentionItem[] = []

  const stuck = await ops.stuckPickups(new Date(now.getTime() - 7 * DAY_MS))
  for (const item of stuck) {
    const minutes = (now.getTime() - item.parent_completed_at.getTime()) / MINUTE_MS
    if (minutes < ALERT_AFTER_MINUTES) continue
    // a canceled purchase leaves the list once nothing is held or owed on it
    if (item.parent_canceled && !item.parent_canceled.money_live) continue
    const order = await ops.orderOfCart(item.parent_cart_id)
    items.push({
      kind: "pickup_missing",
      order_id: order?.order_id ?? null,
      display_id: order?.display_id ?? null,
      parent_cart_id: item.parent_cart_id,
      pickup_cart_id: item.pickup_cart_id,
      since: item.parent_completed_at.toISOString(),
      minutes: Math.floor(minutes),
      retry_stopped: item.retry_stopped ?? null,
      parent_canceled: !!item.parent_canceled,
    })
  }

  for (const pair of await ops.closedWithLivePickup(new Date(now.getTime() - CLOSED_LOOK_BACK_DAYS * DAY_MS))) {
    items.push({
      kind: "closed_pickup_live",
      order_id: pair.order_id,
      display_id: pair.display_id,
      parent_cart_id: pair.parent_cart_id,
      pickup_cart_id: pair.pickup_cart_id,
      since: pair.closed_at.toISOString(),
      minutes: Math.floor((now.getTime() - pair.closed_at.getTime()) / MINUTE_MS),
      retry_stopped: null,
      parent_canceled: true,
      pickup_order: pair.pickup_order,
      card_unpaid: pair.card_unpaid,
    })
  }

  for (const order of await ops.failedRefunds())
    for (const note of order.notes) {
      if (note.settled) continue
      const waited = now.getTime() - Date.parse(note.at)
      items.push({
        kind: "card_refund_sent_back",
        order_id: order.order_id,
        display_id: order.display_id,
        parent_cart_id: null,
        pickup_cart_id: null,
        since: note.at,
        minutes: Math.floor(waited / MINUTE_MS),
        retry_stopped: null,
        parent_canceled: false,
        card_refund: { amount: note.amount, stripe_refund_id: note.stripe_id, shared: note.shared, refund_id: note.refund_id, covered: note.covered },
      })
    }

  for (const order of await ops.pendingRefunds())
    for (const refund of order.pending) {
      const minutes = Math.floor((now.getTime() - Date.parse(refund.since)) / MINUTE_MS)
      if (minutes < PENDING_REFUND_ALERT_AFTER_MINUTES) continue
      items.push({
        kind: "card_refund_pending",
        order_id: order.order_id,
        display_id: order.display_id,
        parent_cart_id: null,
        pickup_cart_id: null,
        since: refund.since,
        minutes,
        retry_stopped: null,
        parent_canceled: false,
        pending_refund: {
          amount: refund.amount,
          stripe_refund_id: refund.stripe_id,
          shared: refund.shared,
          refund_id: refund.refund_id,
          ...(refund.reason ? { reason: refund.reason } : {}),
        },
      })
    }

  // oldest first: the longest wait is the first thing to look at
  return items.sort((a, b) => a.since.localeCompare(b.since))
}

export const attentionOperations = (container: MedusaContainer): AttentionOperations => {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const pickups = pickupRetryOperations(container)
  return {
    stuckPickups: (since) => pickups.stuck(since),
    closedWithLivePickup: (since) => closedWithLivePickup(container, since),
    failedRefunds: () => ordersWithFailedRefundNotes(container),
    pendingRefunds: () => ordersWithPendingRefunds(container),
    orderOfCart: async (cartId) => {
      const { data } = await query.graph({
        entity: "order_cart",
        filters: { cart_id: cartId },
        fields: ["order_id", "order.display_id"],
      })
      const row = data?.[0] as { order_id?: string; order?: { display_id?: number | null } } | undefined
      return row?.order_id ? { order_id: row.order_id, display_id: row.order?.display_id ?? null } : null
    },
  }
}
