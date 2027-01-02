import type { LivestockKind } from "../../../modules/shipping-attributes/livestock-kind"
import type { BuyerCompany } from "./buyer-company"
import type { MailCommonFacts, MailRenderFacts } from "./outbox-delivery"
import { BANK_TRANSFER_PROVIDER_ID } from "../../../modules/acropora-transfer"
import { STRIPE_PROVIDER_ID } from "../stripe-config"
import { ASZF_METADATA_KEY, PARENT_CART_METADATA_KEY, PICKUP_CART_METADATA_KEY } from "../split-completion"
import { type MailContent, type MailOrder, type OrderPlacedExtra, renderOrderPlacedMail } from "./order-placed-mail"
import { cardLast4Of, renderRefundMail } from "./refund-mail"
import { errorText } from "../error-text"

/**
 * WHEN A SHOP MAIL GOES, AND TO WHOM. The Medusa reads sit behind the deps, so
 * the decisions are testable without a database (`operations.ts` has them).
 *
 * Every mail carries an idempotency key (the notification module skips a key
 * it has already sent): a retried event, or both halves of a split reaching
 * here, never send the same mail twice.
 */
export type MailToSend = {
  to: string
  template:
    | "order-placed"
    | "payment-refunded"
    | "order-shipped"
    | "order-status-confirmed"
    | "order-status-out_for_delivery"
    | "order-status-ready_for_pickup"
    | "order-status-closed"
    | "order-status-stocking"
    | "order-status-closed_unsuccessfully"
    | "order-payment-delayed"
    | "order-payment-link"
    | "order-payment-reminder"
    | "order-split"
    // the link to a cart a colleague put together on the phone (`staff-cart/mail.ts`, sent directly, never from the outbox)
    | "staff-cart-link"
    // the acknowledgement of a problem report (OS-rendered only: it has no built-in text)
    | "problem-report-received"
    // the acknowledgement of a withdrawal declaration, on a durable medium (OS-rendered only: it has no built-in text)
    | "withdrawal-received"
    // the newsletter's confirmation link (OS-rendered only: it has no built-in text)
    | "newsletter-confirm"
    // the stock alert's confirmation link (OS-rendered only: it has no built-in text)
    | "stock-alert-confirm"
    // the stock alert's arrival, once per confirmed row (OS-rendered only: it has no built-in text)
    | "stock-alert-arrival"
    // the customer's password-reset link (OS-rendered only: it has no built-in text)
    | "password-reset"
    // the account's mails (OS-rendered only: they have no built-in text)
    | "customer-registered"
    | "customer-updated"
    | "password-changed"
    | "newsletter-unsubscribed"
    | "customer-deleted"
    // the card refused at the checkout (OS-rendered only)
    | "payment-failed"
    // Google sign-in's confirmation link and the notice of the tie (OS-rendered only: they have no built-in text)
    | "google-link-confirm"
    | "google-linked"
    // the account's address confirmation (OS-rendered only: it has no built-in text)
    | "address-confirm"
    // the old shop's closing to an imported UNAS customer (V1 K6, slice 3; OS-rendered only: it has no built-in text)
    | "unas-closing"
    // the password setup to an imported customer who has not signed in (OS-rendered only: it has no built-in text)
    | "unas-password-setup"
    // the payment reached us (card charge, transfer received; card cdb171a9; OS-rendered only: it has no built-in text)
    | "payment-succeeded"
    // a gift card bought in the shop (slice S2): the buyer's receipt, the code to its recipient, the buyer's notice (built-in only)
    | "gift-card-purchased"
    | "gift-card-code"
    | "gift-card-delivered"
    // money back on a gift card after the order got cheaper (card 8580f7f4; built-in only, off until turned on)
    | "gift-card-surplus"
  /** The notification's `trigger_type`; the template when not given. */
  trigger?: string
  idempotency_key: string
  resource_id: string
  content: MailContent
  /**
   * What the OS renders this mail from (Levélsablonok): the builder's own
   * input. Used only with ACROPORA_WEBSHOP_MAIL_RENDERER=os (`deliverShopMail`).
   */
  render?: MailRenderFacts
  /**
   * The common facts when the mail has no order behind it (the newsletter's confirmation): given here, the outbox
   * does not read an order for them.
   */
  common?: MailCommonFacts
}

export type PrepareResult = { action: "send"; mail: MailToSend } | { action: "skip"; reason: string }

export type LoadedOrder = Omit<MailOrder, "pickup" | "livestock_kinds"> & { id: string; email: string | null }

export type OrderMailDeps = {
  cartOf(orderId: string): Promise<{ id: string; metadata: Record<string, unknown> | null } | null>
  /** The split's own idempotent completion (`completeSplitCart`): both orders, placed and linked. */
  completeSplit(cartId: string): Promise<{ order_ids: string[]; pending_pickup_cart_id?: string | null }>
  /** The order a cart became, or null. */
  orderOfCart(cartId: string): Promise<string | null>
  /** Marks the shipped order: its confirmation goes without the pickup order. */
  markWithoutPickup(orderId: string): Promise<void>
  /** The split's own lock (`SPLIT_LOCK_KEY`): no completion makes or links the pickup order while it is held. */
  withSplitLock<T>(cartId: string, job: () => Promise<T>): Promise<T>
  /** What the pickup half's late confirmation asks of the shipped order. */
  shippedOrderOf(orderId: string): Promise<{ without_pickup: boolean; called_off: boolean }>
  /** The shared card payment of an order's mixed cart: the intent's whole amount and this order's part; null if none. */
  sharedHoldOf(orderId: string): Promise<{ total: number; own: number } | null>
  loadOrder(orderId: string): Promise<LoadedOrder | null>
  /**
   * The kinds of live animal in an order (V2.6), for the OS's acclimatisation
   * section. Only the order confirmation asks for them. Never rejects: a read
   * that fails gives none, so the confirmation is never held back by it. A
   * rejection or a throw is caught in prepare as well (`optionalRead`).
   */
  livestockKinds?(orderId: string): Promise<LivestockKind[]>
  /**
   * The company of a company purchase (card aba7120c), for the confirmation's billing sentence; null for a private purchase.
   * Never rejects, like `livestockKinds`: a failed read sends the confirmation without the sentence. A rejection or a throw is
   * caught in prepare as well (`optionalRead`), so the confirmation does not depend on that promise.
   */
  buyerCompany?(orderId: string): Promise<BuyerCompany | null>
}

/**
 * A MIXED CART'S MAIL GOES FROM ITS SHIPPED ORDER, ONCE BOTH ORDERS EXIST.
 *
 * `completeCartWorkflow` emits `order.placed` for each half. The pickup half's
 * own event is skipped (its cart names a parent cart). The shipped half's
 * event runs the split's completion first, the same idempotent, locked call
 * the `order-placed-finish-pickup` subscriber makes: whoever comes second
 * finds both orders and only reads them. So the mail names both orders even
 * when the customer closed the tab after paying.
 *
 * WHEN THE PICKUP ORDER CANNOT BE MADE THEN (card 9bd4da02): the mail says the
 * whole shared hold and that the pickup part is still being made, and the
 * shipped order is marked. The pickup order's own `order.placed` (the retry
 * job made it) then sends its confirmation, once (its key is the pickup
 * order's). A pickup order that is never made sends nothing.
 *
 * NOTHING HERE MAY STOP THE SHIPPED ORDER'S LETTER (nothing tries it again):
 * without the mark it promises no second letter, without the hold it names no
 * amounts.
 */
/**
 * THE LEGAL VERSION THE CUSTOMER ACCEPTED (P0 #2): the `verzio` of the ASZF
 * acceptance record on the cart (`aszf_elfogadas`, written before the payment
 * starts). A mixed cart's pickup half inherits the record, so the main cart's
 * is the same one. Null when there is no usable record.
 */
export const legalVersionOf = (metadata: Record<string, unknown> | null | undefined): string | null => {
  const record = metadata?.[ASZF_METADATA_KEY] as { verzio?: unknown } | null | undefined
  const version = typeof record?.verzio === "string" ? record.verzio.trim() : ""
  return version || null
}

/**
 * A READ THE CONFIRMATION NEVER WAITS ON (barracuda, #821 and #865). "Never rejects" is the real dependency's promise, not
 * prepare's: a rejection, or a throw before any promise is returned, becomes null, and the confirmation goes without that
 * part. prepare has no logger, so the reason goes to the console, with the order id.
 */
const optionalRead = <T>(orderId: string, what: string, read: () => Promise<T>): Promise<T | null> =>
  Promise.resolve()
    .then(read)
    .catch((error: unknown) => {
      console.warn(`Order ${orderId}: the ${what} read failed, the confirmation goes without it (${errorText(error)})`)
      return null
    })

export const prepareOrderPlacedMail = async (
  orderId: string,
  deps: OrderMailDeps,
  /** A resend from the OS ("Értesítő újraküldése"): a new key, so it goes again. */
  resendAt?: number
): Promise<PrepareResult> => {
  const cart = await deps.cartOf(orderId)
  const parentCartId = cart?.metadata?.[PARENT_CART_METADATA_KEY]
  if (typeof parentCartId === "string") return prepareLatePickupMail(orderId, cart!.metadata, parentCartId, deps, resendAt)

  let ids = [orderId]
  let pickupPending = false
  const pickupCart = cart?.metadata?.[PICKUP_CART_METADATA_KEY]
  if (cart && typeof pickupCart === "string" && pickupCart) {
    const split = await deps.completeSplit(cart.id)
    ids = [orderId, ...split.order_ids.filter((id) => id !== orderId)]
    const pending = split.pending_pickup_cart_id
    if (pending) {
      // searched and marked under the split's lock, so no completion can come in between; null: still missing and marked
      const late = await optionalRead(orderId, "pickup order mark", () =>
        deps.withSplitLock(cart.id, async () => {
          const made = await deps.orderOfCart(pending)
          if (!made) await deps.markWithoutPickup(orderId)
          return { made }
        })
      )
      if (late?.made) ids.push(late.made)
      else pickupPending = !!late
    }
  }

  const held = pickupPending ? await optionalRead(orderId, "shared card hold", () => deps.sharedHoldOf(orderId)) : null
  return confirmationOf(orderId, ids, cart?.metadata, deps, {
    key: orderPlacedKey(orderId, resendAt),
    extra: () => (pickupPending ? { pickup_pending: held ? { held_total: held.total, shipped_part: held.own } : {} } : {}),
  })
}

/** The pickup half's own confirmation: only when the shipped order's went without it, and that order is not called off. */
const prepareLatePickupMail = async (
  orderId: string,
  metadata: Record<string, unknown> | null,
  parentCartId: string,
  deps: OrderMailDeps,
  resendAt?: number
): Promise<PrepareResult> => {
  const parentOrderId = await deps.orderOfCart(parentCartId)
  const parent = parentOrderId ? await deps.shippedOrderOf(parentOrderId) : null
  if (!parent?.without_pickup) return { action: "skip", reason: "pickup_half" }
  if (parent.called_off) return { action: "skip", reason: "parent_called_off" }

  return confirmationOf(orderId, [orderId], metadata, deps, {
    key: latePickupKey(orderId, resendAt),
    // a mixed cart is paid by card only together: a card pickup order is paid from the shared hold
    extra: ([order]) => ({ pickup_followup: { shared_card: order!.payment === "ONLINE_CARD" } }),
    pickup: true,
  })
}

const confirmationOf = async (
  orderId: string,
  ids: string[],
  metadata: Record<string, unknown> | null | undefined,
  deps: OrderMailDeps,
  options: { key: string; extra: (orders: LoadedOrder[]) => OrderPlacedExtra; pickup?: boolean }
): Promise<PrepareResult> => {
  const loaded = await Promise.all(ids.map((id) => deps.loadOrder(id)))
  if (loaded.some((order) => !order)) return { action: "skip", reason: "order_missing" }
  const orders = loaded as LoadedOrder[]

  const to = orders[0].email?.trim()
  if (!to) return { action: "skip", reason: "no_email" }

  const extra = options.extra(orders)
  const { livestockKinds, buyerCompany } = deps
  const kinds = await Promise.all(
    orders.map((order) => (livestockKinds ? optionalRead(order.id, "livestock kinds", () => livestockKinds(order.id)) : null))
  )
  // the billing address is the cart's: both halves of a mixed cart carry the same company, the main order's is read
  const company = buyerCompany ? await optionalRead(orderId, "buyer company", () => buyerCompany(orderId)) : null
  const mailOrders = orders.map(({ id, email: _email, ...order }, index) => ({
    ...order,
    pickup: options.pickup ?? id !== orderId,
    ...(kinds[index] ? { livestock_kinds: kinds[index] } : {}),
  }))
  return {
    action: "send",
    mail: {
      to,
      template: "order-placed",
      idempotency_key: options.key,
      resource_id: orderId,
      content: renderOrderPlacedMail(mailOrders, company, extra),
      render: {
        template: "order-placed",
        // `buyer_company` is absent for a private purchase: the request to the OS is then what it was
        facts: {
          orders: mailOrders,
          legal_version: legalVersionOf(metadata),
          ...(company ? { buyer_company: company } : {}),
          ...extra,
        },
      },
    },
  }
}

export const latePickupKey = (orderId: string, resendAt?: number) =>
  `order-placed-pickup:${orderId}${resendAt === undefined ? "" : `:resend:${resendAt}`}`

export const orderPlacedKey = (orderId: string, resendAt?: number) =>
  `order-placed:${orderId}${resendAt === undefined ? "" : `:resend:${resendAt}`}`

export type LoadedPayment = {
  id: string
  provider_id: string | null
  refunds: { id: string; amount: number; created_at: string | Date | null }[]
  /** The captures (card cdb171a9: the payment succeeded mail); absent for a loader that does not read them. */
  captures?: { id: string; amount: number; created_at: string | Date | null }[]
  /** Set when Medusa has the payment fully captured. */
  captured_at?: string | Date | null
  session_data: Record<string, unknown> | null
  payment_data: Record<string, unknown> | null
  order: { id: string; display_id: number | string; email: string | null; digital?: boolean; store_pickup?: boolean } | null
}

export type RefundMailDeps = { loadPayment(paymentId: string): Promise<LoadedPayment | null> }

export type PaymentSucceededSkip =
  | "payment_missing"
  | "not_card_or_transfer"
  | "order_missing"
  | "no_email"
  | "no_capture"
  | "partial_transfer"

/**
 * THE PAYMENT REACHED US (card cdb171a9; Balázs 2026-12-17, UNAS "Sikeres fizetés"): `payment.captured` carries the payment's id. A card payment is
 * captured once, when the parcel is made up (not when the order is placed: that is the confirmation's day), a bank transfer when the receipt is booked.
 * A transfer paid in parts is NOT yet "paid": its mail waits for the capture that completes it (`captured_at`). Cash on delivery and pay at the store are
 * not mailed (the money changes hands at the door). The amount is the capture's (a card) or the captures' sum (a transfer), in whole forint, never Stripe's figure. Rendered by the OS only: the mail has no
 * built-in text.
 */
export const preparePaymentSucceededMail = async (
  paymentId: string,
  deps: RefundMailDeps
): Promise<
  { action: "skip"; reason: PaymentSucceededSkip } | { action: "send"; mail: MailToSend & { render: MailRenderFacts } }
> => {
  const payment = await deps.loadPayment(paymentId)
  if (!payment) return { action: "skip", reason: "payment_missing" }
  const isCard = payment.provider_id === STRIPE_PROVIDER_ID
  const isTransfer = payment.provider_id === BANK_TRANSFER_PROVIDER_ID
  if (!isCard && !isTransfer) return { action: "skip", reason: "not_card_or_transfer" }
  if (!payment.order) return { action: "skip", reason: "order_missing" }
  const to = payment.order.email?.trim()
  if (!to) return { action: "skip", reason: "no_email" }
  const captures = payment.captures ?? []
  if (!captures.length) return { action: "skip", reason: "no_capture" }
  if (isTransfer && !payment.captured_at) return { action: "skip", reason: "partial_transfer" }

  const time = (value: string | Date | null) => (value ? new Date(value).getTime() : 0)
  const newest = captures.reduce((latest, capture) => (time(capture.created_at) >= time(latest.created_at) ? capture : latest))
  /*
    THE AMOUNT (barracuda #1143 and the OS review): a CARD capture's own amount (a card order charged in two parts, two parcels, gets two mails, each with
    ITS charge, not the running total), a bank TRANSFER's whole payment (the sum of its captures: it is mailed only once, when it is complete). WHOLE
    FORINT: the OS refuses a fractional amount (a 422: the mail would stand in the outbox), and a forint has no minor unit.
  */
  const amount = Math.round(isTransfer ? captures.reduce((sum, capture) => sum + capture.amount, 0) : newest.amount)
  return {
    action: "send",
    mail: {
      to,
      template: "payment-succeeded",
      idempotency_key: `payment-succeeded:${newest.id}`,
      resource_id: payment.order.id,
      // never sent as it is: the OS renders the text, and the renderer switch is checked by the caller
      content: { subject: "", text: "", html: "" },
      render: {
        template: "payment-succeeded",
        facts: {
          display_id: payment.order.display_id,
          amount,
          ...(payment.order.digital ? { digital: true as const } : {}),
          ...(payment.order.store_pickup ? { store_pickup: true as const } : {}),
        },
      },
    },
  }
}

/** `payment.refunded` carries the payment's id: the mail is about its newest refund. */
export const prepareRefundMail = async (paymentId: string, deps: RefundMailDeps): Promise<PrepareResult> => {
  const payment = await deps.loadPayment(paymentId)
  if (!payment) return { action: "skip", reason: "payment_missing" }
  // Card refunds only; a cash on delivery refund goes another way (bank transfer, by hand).
  if (payment.provider_id !== STRIPE_PROVIDER_ID) return { action: "skip", reason: "not_card" }
  if (!payment.order) return { action: "skip", reason: "order_missing" }
  const to = payment.order.email?.trim()
  if (!to) return { action: "skip", reason: "no_email" }
  if (!payment.refunds.length) return { action: "skip", reason: "no_refund" }

  const time = (value: string | Date | null) => (value ? new Date(value).getTime() : 0)
  const newest = payment.refunds.reduce((latest, refund) =>
    time(refund.created_at) >= time(latest.created_at) ? refund : latest
  )

  const refund = {
    display_id: payment.order.display_id,
    amount: newest.amount,
    refunded_total: payment.refunds.reduce((sum, refund) => sum + refund.amount, 0),
    last4: cardLast4Of([payment.session_data, payment.payment_data]),
  }
  return {
    action: "send",
    mail: {
      to,
      template: "payment-refunded",
      idempotency_key: `payment-refunded:${newest.id}`,
      resource_id: payment.order.id,
      content: renderRefundMail(refund),
      render: { template: "payment-refunded", facts: { refund } },
    },
  }
}
