import { MedusaError } from "@medusajs/framework/utils"

import { type PaymentLinkConfig, paymentLinkUrl } from "./link-config"
import { CARD_MINIMUM_HUF, isBelowCardMinimum } from "../card-minimum"
import { signPaymentLink } from "./link-token"
import type { ReleaseSide } from "./release-hold"
import {
  ORDER_PAYMENT_METADATA_KEY,
  orderPaymentView,
  type StoredOrderPayment,
  storedOrderPaymentOf,
} from "./state"

/**
 * "FIZETÉSI LINK KÜLDÉSE" (brief, point 4): the goods arrived, the order is
 * paid for through a link to its own page. The amount is the order's CURRENT
 * total: an item that dropped out went through an order edit (#482) first.
 *
 * A MIXED CART'S PAIR PAYS TOGETHER (acrobot 26483, decision 3): each order
 * gets its own collection for its own total, and the link pays both with one
 * Stripe payment, as at checkout (`stripe_joint` / `stripe_joined`).
 *
 * THE LINK LIVES TO THE END OF THE 6TH DAY (decision 2: the reminder on day 3,
 * the close after day 6). Sending it again is a new record with a new deadline;
 * an earlier link reads "superseded", except one sent the same day for the same
 * amount, which is the same link.
 */
export const LINK_DAYS = 6

const budapestDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Budapest" })

/**
 * The last millisecond of the `LINK_DAYS`th day after the sending, in Budapest: the mails and the pages say "valid to the end
 * of <day>", so the link, and the closing of an unpaid order with it, must not end at the hour it was sent (barracuda,
 * 89306). The one deadline of all three links: payment, difference, telephone cart.
 */
export const linkExpiresAt = (sentAt: Date): Date => {
  const [year, month, day] = budapestDate.format(sentAt).split("-").map(Number)
  const nextUtcMidnight = Date.UTC(year, month - 1, day + LINK_DAYS + 1)
  // Budapest is UTC+2 or UTC+1 at its midnight (the clock changes at 2-3 am, never at midnight)
  const midnight = [2, 1]
    .map((hours) => nextUtcMidnight - hours * 60 * 60 * 1000)
    .find((instant) => budapestDate.format(instant - 1) !== budapestDate.format(instant))!
  return new Date(midnight - 1)
}

export type PaymentLinkOperations = {
  /** The order and its mixed-cart pair, the shipped (paying) order first. */
  loadPair(orderId: string): Promise<{ primary: ReleaseSide; pickup: ReleaseSide | null } | null>
  /**
   * The order's collection for what it still owes (Medusa's
   * `createOrUpdateOrderPaymentCollectionWorkflow`): a new one after the
   * released hold, or the open one with its amount brought up to date.
   */
  ensureCollection(orderId: string): Promise<{ id: string; amount: number } | null>
  /**
   * A NEW collection for exactly this amount (Medusa's
   * `createOrderPaymentCollectionWorkflow`): the difference's own, beside the
   * hold's, which `ensureCollection` would cancel and reopen.
   */
  openCollection(orderId: string, amount: number): Promise<{ id: string; amount: number }>
  /** These keys written; the order module merges them, every other key stays (card d35290f2). */
  setMetadata(orderId: string, keys: Record<string, unknown>): Promise<void>
}

export type SentPaymentLink = {
  state: "link_sent"
  link: { url: string; expires_at: string; amount: number }
  sent_at: string
  /** The orders the link pays: the shipped one first. */
  orders: { order_id: string; display_id: number | null; amount: number }[]
}

const refuse = (message: string): never => {
  throw new MedusaError(MedusaError.Types.CONFLICT, message)
}

/** A link for less than a card can pay would end in Stripe's error on the payment page: none is sent. */
const refuseBelowCardMinimum = (amount: number) => {
  if (isBelowCardMinimum(amount)) {
    refuse(
      `Bankkártyával ${CARD_MINIMUM_HUF} Ft alatt nem lehet fizetni, ezért a ${Math.round(amount)} Ft-ra fizetési link nem küldhető. Rendezd a rendelés módosításával, vagy állítsd előre utalásra, ha a rendelés engedi.`
    )
  }
}

const REFUSALS: Record<string, string> = {
  hold: "A kártya még zárolva van: a fizetési link a zárolás feloldása („Csúszik a szállítás”) után küldhető.",
  paid: "A rendelést már kifizették, nincs mit fizetni.",
  expired: "A fizetési határidő lejárt, a rendelés lezárult. Új link nem küldhető.",
  none: "Ez a rendelés nem kártyás fizetésű, fizetési link nem küldhető.",
}

export const sendPaymentLink = async (
  orderId: string,
  ops: PaymentLinkOperations,
  config: PaymentLinkConfig,
  now: () => Date = () => new Date()
): Promise<SentPaymentLink> => {
  const pair = await ops.loadPair(orderId)
  if (!pair) throw new MedusaError(MedusaError.Types.NOT_FOUND, `Order ${orderId} was not found`)
  const sides = [pair.primary, ...(pair.pickup ? [pair.pickup] : [])]

  const view = orderPaymentView(pair.primary)
  if (view.due?.reason === "difference") {
    refuseBelowCardMinimum(view.due.amount)
    return sendDifferenceLink(pair, view.due.amount, ops, config, now)
  }

  const stored = storedOrderPaymentOf(pair.primary.metadata)
  // a released hold (L1), or a split-off order that never had one (C/3)
  if (!stored || (!stored.released_at && stored.kind !== "split")) {
    refuse(REFUSALS[view.state] ?? REFUSALS.hold)
  }
  if (stored!.state === "paid" || stored!.state === "expired") refuse(REFUSALS[stored!.state])

  const collections: { side: ReleaseSide; id: string; amount: number }[] = []
  for (const side of sides) {
    const collection = await ops.ensureCollection(side.order_id)
    // a pickup order that owes nothing (its items dropped) is paid with nothing
    if (!collection || !(collection.amount > 0)) {
      if (side === pair.primary) refuse("A rendelés végösszege 0 Ft, nincs mit fizetni. Ha üres, törölni kell.")
      continue
    }
    collections.push({ side, ...collection })
  }

  const amount = collections.reduce((sum, collection) => sum + collection.amount, 0)
  refuseBelowCardMinimum(amount)
  const sentAt = now()
  const expiresAt = linkExpiresAt(sentAt)
  const token = signPaymentLink(
    { order_id: pair.primary.order_id, collection_id: collections[0].id, amount, expires_at: expiresAt.getTime() },
    config.secret
  )
  const url = paymentLinkUrl(config, token)

  const link: NonNullable<StoredOrderPayment["link"]> = {
    collection_id: collections[0].id,
    pickup_collection_id: collections[1]?.id ?? null,
    sent_at: sentAt.toISOString(),
    expires_at: expiresAt.toISOString(),
    reminded_at: null,
    amount,
    url,
  }
  for (const side of sides) {
    const own = storedOrderPaymentOf(side.metadata) ?? stored!
    // only the own key (card d35290f2): the order module merges it
    await ops.setMetadata(side.order_id, {
      [ORDER_PAYMENT_METADATA_KEY]: { ...own, state: "link_sent", link } satisfies StoredOrderPayment,
    })
  }

  return {
    state: "link_sent",
    link: { url, expires_at: link.expires_at, amount },
    sent_at: link.sent_at,
    orders: collections.map(({ side, amount: own }) => ({
      order_id: side.order_id,
      display_id: side.display_id,
      amount: own,
    })),
  }
}

/**
 * THE DIFFERENCE OVER A HOLD THAT STAYS (Balázs, 2026-10-05 18:01 UTC; plan
 * section 5): an item was added after the order, and the order costs more
 * than the card holds. The hold is taken at Kiszállítás as before; the link
 * pays only the difference, through its own new collection, so the hold's
 * collection is never touched. Kiszállítás waits until it is paid.
 */
const sendDifferenceLink = async (
  pair: { primary: ReleaseSide; pickup: ReleaseSide | null },
  amount: number,
  ops: PaymentLinkOperations,
  config: PaymentLinkConfig,
  now: () => Date
): Promise<SentPaymentLink> => {
  /*
    A MIXED CART'S SHIPPED ORDER (card c46502c8): the difference is the shipped
    order's alone (its total less its part of the shared hold), paid through
    its own new collection by a plain Stripe payment. The pickup order's
    collection, state and part of the hold are not touched.
  */
  const order = pair.primary
  const collection = await ops.openCollection(order.order_id, amount)

  const sentAt = now()
  const expiresAt = linkExpiresAt(sentAt)
  const token = signPaymentLink(
    { order_id: order.order_id, collection_id: collection.id, amount, expires_at: expiresAt.getTime() },
    config.secret
  )
  const url = paymentLinkUrl(config, token)
  const link: NonNullable<StoredOrderPayment["link"]> = {
    collection_id: collection.id,
    pickup_collection_id: null,
    sent_at: sentAt.toISOString(),
    expires_at: expiresAt.toISOString(),
    reminded_at: null,
    amount,
    url,
  }
  await ops.setMetadata(order.order_id, {
    [ORDER_PAYMENT_METADATA_KEY]: { kind: "difference", state: "link_sent", link } satisfies StoredOrderPayment,
  })

  return {
    state: "link_sent",
    link: { url, expires_at: link.expires_at, amount },
    sent_at: link.sent_at,
    orders: [{ order_id: order.order_id, display_id: order.display_id, amount }],
  }
}
