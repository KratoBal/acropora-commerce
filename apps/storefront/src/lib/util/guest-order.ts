import type { Key } from "@lib/i18n/dictionary"
import { fizetesiHelyzet, type FizetesiHelyzet } from "./fizetesi-helyzet"

import type { ProblemKind } from "./problem-report"
import type { Visszajaro } from "./visszajaro"

/**
 * THE GUEST ORDER PAGE'S SHAPES AND RULES (V1.1). The answer of `POST /store/guest-orders/lookup`
 * (backend `workflows/utils/guest-order/lookup.ts`, the customer-safe view) and the pure decisions
 * the page makes from it. Nothing here touches the network or the DOM.
 */
export type GuestOrderStatus = {
  status: string
  label: string
  updated_at: string
  history: { to_label: string; created_at: string }[]
}

export type GuestOrderTracking = {
  carrier: string
  number: string
  url: string | null
}

/**
 * A problem report the customer filed for the order, as the shop gives it back: the case reference, the kind,
 * the time and a two-step state. No text, phone number or photo comes back, and no promise is made by either state.
 */
export type GuestProblemReport = {
  id: string
  kind: ProblemKind
  created_at: string
  stage: "received" | "in_progress"
}

/**
 * A withdrawal declaration the customer made for the order, as the shop gives it back: the reference, the time of
 * receipt and the order lines it names. No name and no stage: nothing is promised about what follows.
 */
export type GuestWithdrawal = {
  id: string
  created_at: string
  item_ids: string[]
}

export type GuestPaymentKind =
  "card" | "card_released" | "card_link" | "cod" | "store" | "transfer"

export type GuestOrder = {
  display_id: number | string
  created_at: string | null
  total: number
  currency_code: string
  payment_status: string | null
  /**
   * how the order is paid (`card_link`: a card order paid through the payment link); absent from an older shop answer, or
   * null when the shop does not know: then the general sentence stands
   */
  payment_kind?: GuestPaymentKind | null
  /** after an advance by transfer (card d31a66a3, 2b): what is still to pay; absent or null otherwise */
  outstanding?: number | null
  /**
   * the advance proforma's number, for the balance's transfer (acrobot 63071); absent from an older shop answer, or null when the
   * shop has none: the sentence that names it is then left out
   */
  balance_reference?: string | null
  business_status: GuestOrderStatus | null
  /** `id`: the order line's id (the problem report names the lines by it) */
  items: {
    id: string
    title: string
    quantity: number
    total: number
    /** the price before a coupon, when a coupon changed it */
    original_total?: number
    /** the cash on delivery fee's line: outside Hungarian the page names it, not its stored title */
    cod_fee?: true
  }[]
  /** the order itself is canceled; present only then */
  canceled?: boolean
  /** what stands between the lines and the total, each only when there is one (absent from an older shop answer too) */
  discount?: number
  gift_card?: number
  points_credit?: number
  /** money given back on an order that stands: the total is already without it */
  refunded?: number
  /** a called-off order: what goes back, by means of payment (`visszajaro.ts`); absent when the payment status says it all */
  refunds?: Visszajaro[]
  /** a called-off pickup half whose card money is its shipped order's: this order cannot say what goes back */
  payment_on_shipped_order?: boolean
  /** called off before anything left the shop: nothing to withdraw from and no parcel to report (the shop refuses both) */
  cancelled_before_dispatch?: boolean
  /** a called-off order: whether there is an invoice to download; absent when the shop could not ask: the button then stays */
  invoice_available?: boolean
  shipping: {
    amount?: number
    original_amount?: number
    method_name: string
    /** the dictionary key of the method's name; absent from an older shop answer, then `method_name` is shown */
    method_name_key?: string
    /** the name outside Hungarian when it is no dictionary text (the carrier's mark) */
    method_name_fixed?: string
    pickup_point: { name: string; address: string } | null
    store_pickup: boolean
  } | null
  tracking: GuestOrderTracking | null
  /** absent from an older shop answer: then there is nothing to list */
  problem_reports?: GuestProblemReport[]
  /** the order's withdrawal declarations, the oldest first; absent from an older shop answer: then there is nothing to list */
  withdrawals?: GuestWithdrawal[]
  /**
   * the order holds a live animal; absent from an older shop answer. NOT `shipping.store_pickup`: the store pickup is
   * offered for every cart, a live animal is only one reason for it.
   */
  live_animal?: boolean
}

export type GuestOrderLookupResult =
  | { ok: true; orders: GuestOrder[] }
  | { ok: false; kind: "not_found" | "too_many" | "invalid" | "unavailable" }

/** The seven business statuses of the shop, by their code, to the dictionary group `guestOrder.status`. */
export const STATUS_KEY = {
  pending_processing: "pendingProcessing",
  confirmed: "confirmed",
  stocking: "stocking",
  out_for_delivery: "outForDelivery",
  ready_for_pickup: "readyForPickup",
  closed: "closed",
  closed_unsuccessfully: "closedUnsuccessfully",
} as const

/**
 * The payment states that SAY something to a customer, to the dictionary group `guestOrder.payment`.
 * Any other state (authorized, requires_action, canceled ...) has no line: a word the customer would
 * not understand is worse than none.
 */
export const PAYMENT_KEY = {
  not_paid: "awaiting",
  awaiting: "awaiting",
  captured: "paid",
  partially_captured: "paid",
  refunded: "refunded",
  partially_refunded: "partiallyRefunded",
} as const

export const statusTextKeys = (
  code: string,
): { label: Key; text: Key } | null => {
  const key = (STATUS_KEY as Record<string, string | undefined>)[code]
  return key
    ? {
        label: `guestOrder.status.${key}.label` as Key,
        text: `guestOrder.status.${key}.text` as Key,
      }
    : null
}

/**
 * THE GUEST PAGE'S PAYMENT LINE, by the shared payment situation (`fizetesi-helyzet.ts`; barracuda on #886, #891; acrobot 60734).
 * The bank transfer keeps its sentence (`awaiting`); a card order paid through the link has the link's rule (`awaitingLink`); a
 * released hold its own (`awaitingRelease`: no link and no deadline is claimed). Cash on delivery and paying in the store are paid
 * at handover, and a plain card order is held, not waited on: no line, as for any state that tells the customer nothing. A method
 * the shop did not send keeps the general line.
 */
const GUEST_KEY: Record<FizetesiHelyzet, string | null> = {
  feloldott: "awaitingRelease",
  linkre_var: "awaitingLink",
  atutalasra_var: "awaiting",
  varakozik: "awaiting",
  kartya_var: null,
  atvetelkor: null,
  boltban: null,
  lezart_zarolas: null,
  eloleg_beerkezett: "advanceReceived",
  nincs_fizetendo: "paid",
  kartyara_vissza: "returnedToGiftCard",
}

/** The status of a called-off order no money moved on (`penz-nelkul.ts`): "Lemondva", with no sentence about a refund. */
export const CANCELLED_UNPAID_TEXT_KEYS: { label: Key; text: Key } = {
  label: "guestOrder.status.cancelled.label",
  text: "guestOrder.status.cancelled.text",
}

/** The sentence that promises the money back (`visszateritestIgerhet` in `lemondott-rendeles.ts` says when it may stand). */
export const CALLED_OFF_REFUND_TEXT: Key =
  "guestOrder.status.closedUnsuccessfully.text"

/** For an order that cannot tell whether its money came in: a mixed cart's pickup half (`payment_on_shipped_order`). */
export const CALLED_OFF_MAYBE_PAID_TEXT: Key =
  "guestOrder.status.cancelled.maybePaid"

export const paymentTextKeys = (
  state: string | null,
  kind: GuestPaymentKind | null = null,
  total: number | null = null,
  order: {
    giftCard?: boolean
    canceled?: boolean
    business?: string | null
  } = {},
): { label: Key; text: Key } | null => {
  const helyzet = fizetesiHelyzet(
    state,
    kind,
    // the business state matters here only for a called-off gift card order: the page's other lines go by the kind
    order.giftCard ? (order.business ?? null) : null,
    total,
    { ajandekkartya: order.giftCard, lemondott: order.canceled },
  )
  const key = helyzet
    ? GUEST_KEY[helyzet]
    : state
      ? (PAYMENT_KEY as Record<string, string | undefined>)[state]
      : undefined
  return key
    ? {
        label: `guestOrder.payment.${key}.label` as Key,
        text: `guestOrder.payment.${key}.text` as Key,
      }
    : null
}

const CARRIER_NAMES: Record<string, string> = { foxpost: "Foxpost", gls: "GLS" }

/** The carrier as the customer knows it; an unknown one is shown as stored, never invented. */
export const carrierName = (carrier: string): string =>
  CARRIER_NAMES[carrier.toLowerCase()] ?? carrier

/** A tracking link may be shown only when it is an https address (the backend checks too). */
export const safeTrackingUrl = (url: string | null): string | null =>
  url && /^https:\/\/[^\s]+$/i.test(url) ? url : null

export const lookupErrorKey = (
  kind: Extract<GuestOrderLookupResult, { ok: false }>["kind"],
): Key =>
  kind === "not_found"
    ? "guestOrder.errorNotFound"
    : kind === "too_many"
      ? "guestOrder.errorTooMany"
      : kind === "invalid"
        ? "guestOrder.errorNotFound"
        : "guestOrder.errorUnavailable"

/** The backend's HTTP status as the page's kind of failure. */
export const lookupKindOfStatus = (
  status: number | undefined,
): Extract<GuestOrderLookupResult, { ok: false }>["kind"] =>
  status === 404 || status === 400
    ? status === 404
      ? "not_found"
      : "invalid"
    : status === 429
      ? "too_many"
      : "unavailable"

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type GuestFormErrors = { orderNumber?: Key; email?: Key }

/** The form's own checks, before anything leaves the browser. Empty object: send it. */
export const guestFormErrors = (input: {
  orderNumber: string
  email: string
}): GuestFormErrors => {
  const errors: GuestFormErrors = {}
  const number = input.orderNumber.trim().replace(/^#/, "")
  if (number === "") errors.orderNumber = "guestOrder.errorRequired"
  else if (!/^\d{1,10}$/.test(number))
    errors.orderNumber = "guestOrder.errorNumber"
  const email = input.email.trim()
  if (email === "") errors.email = "guestOrder.errorRequired"
  else if (!EMAIL.test(email) || email.length > 254)
    errors.email = "guestOrder.errorEmail"
  return errors
}

/** The orders in the order the page shows them: the one to be delivered first, the store pickup after. */
export const orderedForPage = (orders: GuestOrder[]): GuestOrder[] =>
  [...orders].sort(
    (a, b) =>
      Number(a.shipping?.store_pickup === true) -
        Number(b.shipping?.store_pickup === true) ||
      Number(a.display_id) - Number(b.display_id),
  )

/** A purchase is split when it has a store pickup order next to an order of another kind. */
export const isSplitPurchase = (orders: GuestOrder[]): boolean =>
  orders.length === 2 &&
  orders.filter((order) => order.shipping?.store_pickup === true).length === 1
