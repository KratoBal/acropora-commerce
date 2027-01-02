/**
 * THE GUEST ORDER PAGE'S LOOKUP (V1.1): the order number and the e-mail address the customer ordered
 * with show the order, with no account. The decision lives here, the Medusa side in `operations.ts`.
 *
 * WHO MAY SEE WHAT, AND WHY IT IS SAFE TO ANSWER AT ALL
 *  - The e-mail address is the second factor. An order number alone is a counter anyone can walk, so
 *    every miss is ONE answer (`null`): no such order, a wrong address and a malformed number are the
 *    same to the caller, and the route cannot be used to ask which order numbers exist.
 *  - The answer carries what the customer's own mail already showed: the lines, the amounts, the
 *    shipping method and the parcel shop's name and address (a public place), the business status,
 *    the payment state and the tracking. NEVER the e-mail address, a name, a phone number, or a
 *    home address. A problem report the customer filed shows only its case reference, its kind, its
 *    time and a two-step state: never the text, the phone number or the photos.
 *  - A MIXED CART IS TWO ORDERS and the customer ordered once: the sibling orders of the same cart
 *    come with the requested one, but only those whose own address matches too. The requested order
 *    is first.
 *
 * The attempt limits are the route's middleware (`attempt-limits.ts`); this file only decides.
 */
import type { StoredTracking } from "../order-tracking"
import { trackingOf } from "../order-tracking"
import { storedOrderPaymentOf } from "../order-payment/state"
import { BALANCE_REFERENCE_KEY } from "../order-payment/transfer-receipt"
import type { PaymentRole } from "../payment-eligibility"
import type { ProblemKind } from "../../../modules/order-problem-report/types"
import { heldWithShippedOrder, isCalledOff, type OrderRefundPart, type RefundOrder } from "../order-refunds"

export type GuestOrderSource = {
  id: string
  display_id: number | string
  email: string | null
  created_at: Date | string | null
  total: number
  currency_code: string
  payment_status: string | null
  /** after an advance by transfer (2b): what is still to pay; absent or null otherwise (`orderOutstanding`) */
  outstanding?: number | null
  /** the payment role the order was placed with (`orderPaymentRoleOf`); absent or null when unknown */
  payment_role?: PaymentRole | null
  /** Medusa's own order status (`canceled` when the shop canceled it); absent from an older source */
  order_status?: string | null
  /** `cod_fee`: the cash on delivery fee's own line, which the page names in its own language */
  items: { id: string; title: string; quantity: number; total: number; original_total?: number; cod_fee?: true }[]
  discount?: number
  gift_card?: number
  points_credit?: number
  refunded?: number
  shipping_method: {
    amount?: number
    original_amount?: number
    name: string
    data?: Record<string, unknown> | null
    /** the shipping option is the store pickup one (decided by the option id, never by the name) */
    store_pickup: boolean
    /** the storefront's dictionary key of the method's name, when the option is a bound one */
    text_key?: string
    /** the name in another language when it is no dictionary text (the carrier's mark) */
    fixed_name?: string
  } | null
  metadata: Record<string, unknown> | null
  /** what the refund rule reads (`order-refunds.ts`); never part of the view */
  refund_facts?: RefundOrder
}

export type GuestOrderStatus = {
  status: string
  label: string
  updated_at: string
  history: { to_label: string; created_at: string }[]
}

/** One problem report of the order, as the customer sees it again. */
export type GuestProblemReport = {
  /** the case reference the customer was given when filing */
  id: string
  kind: ProblemKind
  created_at: string
  /** received: the shop has it; in_progress: the shop's team took it over. No promise is made by either. */
  stage: "received" | "in_progress"
}

/** What the module stores of a report that the customer view needs (the rest never reaches it). */
export type StoredProblemReport = { id: string; kind: ProblemKind; created_at: Date | string; status: string }

/**
 * One withdrawal declaration of the order, as the customer sees it again: the reference, the time of receipt (the shop
 * server's) and the lines. No name and no stage: nothing is promised about what follows, the shop's team decides that.
 */
export type GuestWithdrawal = {
  id: string
  created_at: string
  item_ids: string[]
}

/** What the module stores of a declaration that the customer view needs (the rest never reaches it). */
export type StoredWithdrawal = { id: string; created_at: Date | string; item_ids: string[] }

export type GuestOrderView = {
  display_id: number | string
  created_at: string | null
  total: number
  currency_code: string
  /** a whitelisted Medusa payment status, or null */
  payment_status: string | null
  /**
   * HOW THE ORDER IS PAID, for the sentence under its payment status (barracuda on #886, acrobot 60734): the waiting differs by
   * the method. `card_released`: a card order whose hold the shop released, before the payment link (it goes when the goods
   * arrive). `card_link`: the link went out (it lives 6 days, with a reminder on day 3). `null` when the method is not known:
   * the page keeps its general sentence.
   */
  payment_kind: GuestPaymentKind | null
  /**
   * AFTER AN ADVANCE (card d31a66a3, 2b): what is still to pay, for the page's "Hátralék" line (acrobot 61267). `null` for any
   * order that is not partly paid.
   */
  outstanding: number | null
  /**
   * The advance proforma's number the customer names on the balance's transfer (acrobot 63071): only with a balance, and only
   * a document number. `null` when the shop has none: the page then leaves the sentence out.
   */
  balance_reference: string | null
  business_status: GuestOrderStatus | null
  /** `cod_fee`: the cash on delivery fee's own line, which the page names in its own language */
  items: { id: string; title: string; quantity: number; total: number; original_total?: number; cod_fee?: true }[]
  /**
   * The order itself is canceled. Present only then. The payment status cannot say it: an order a gift card paid in full has
   * no payment collection, so a canceled one still reads `not_paid`.
   */
  canceled?: true
  /** what stands between the lines and the total, each only when there is one: a coupon, a gift card, points */
  discount?: number
  gift_card?: number
  points_credit?: number
  refunded?: number
  /** a called-off order: what goes back to the customer, by means of payment, and whether it did (`order-refunds.ts`) */
  refunds?: OrderRefundPart[]
  /** a called-off pickup half whose card money is its shipped order's: this order cannot say what goes back. Present only then. */
  payment_on_shipped_order?: true
  /**
   * called off before anything left the shop (`order-dispatch.ts`): the page offers no withdrawal and no problem report, and
   * their routes refuse them. Present only then.
   */
  cancelled_before_dispatch?: true
  /** a called-off order only: whether the OS has an invoice to download; absent when it could not be asked (the button stays) */
  invoice_available?: boolean
  shipping: {
    /** the shipping's price after a coupon, and before it when the two differ */
    amount?: number
    original_amount?: number
    method_name: string
    method_name_key?: string
    method_name_fixed?: string
    pickup_point: { name: string; address: string } | null
    /** the order is collected in the store (a mixed cart's live-animal order): the page names its block by this */
    store_pickup: boolean
  } | null
  tracking: StoredTracking | null
  /** the order's problem reports, the oldest first; empty when there are none */
  problem_reports: GuestProblemReport[]
  /** the order's withdrawal declarations, the oldest first; empty when there are none */
  withdrawals: GuestWithdrawal[]
  /**
   * the order holds a live animal (a product the OS marked with a livestock kind). The page keeps the withdrawal button
   * back from such an order until the owner and the lawyer say whether the right applies to a live animal. NOT the same
   * as `shipping.store_pickup`: the store pickup is offered for every cart, a live animal is only one reason for it.
   */
  live_animal: boolean
}

export type GuestPaymentKind = "card" | "card_released" | "card_link" | "cod" | "store" | "transfer"

const KIND_OF_ROLE: Record<PaymentRole, GuestPaymentKind> = {
  ONLINE_CARD: "card",
  COD: "cod",
  PAY_AT_STORE: "store",
  BANK_TRANSFER: "transfer",
}

/**
 * The payment-link states the shop writes on the order (`order-payment/state.ts`) while the customer can pay by the link: the
 * link sent, the reminder sent (a split-off order is in the same states). NOT `awaiting_payment`: the hold is released but no
 * link went out yet, it goes when the goods arrive, so no link and no deadline may be claimed (barracuda on #891). NOT
 * `expired`: the order is then closed.
 */
const LINK_STATES = new Set(["link_sent", "reminded"])

/**
 * The kind of payment the customer is waiting on. A card order in a link state is `card_link`, one whose hold was released and
 * whose link is still to come is `card_released`, whatever the role reads.
 *
 * ONLY ON AN OPEN ORDER (barracuda on #891 and #894): nothing clears `metadata.acropora_payment` when an order ends, so an order
 * that is over would still read "we send the link when the goods arrive" or "the link is valid for 6 days". The stored state
 * counts only while the order is open: Medusa's status is not one of the ending ones, and the business status is not one of
 * the two closing ones (closed: the shop closed it, the customer may have paid some other way, e.g. in cash at pickup;
 * closed_unsuccessfully). Otherwise the role's own kind stands, which has no waiting line.
 */
const ENDED_ORDER_STATUSES = new Set(["canceled", "archived", "completed"])
const CLOSING_BUSINESS_STATUSES = new Set(["closed", "closed_unsuccessfully"])

export const guestPaymentKind = (
  source: Pick<GuestOrderSource, "metadata" | "payment_role" | "order_status">,
  business: Pick<GuestOrderStatus, "status"> | null = null,
): GuestPaymentKind | null => {
  const open =
    !ENDED_ORDER_STATUSES.has(source.order_status ?? "") && !CLOSING_BUSINESS_STATUSES.has(business?.status ?? "")
  const stored = open ? storedOrderPaymentOf(source.metadata) : null
  if (stored && LINK_STATES.has(stored.state)) return "card_link"
  if (stored?.state === "awaiting_payment") return "card_released"
  return source.payment_role ? KIND_OF_ROLE[source.payment_role] : null
}

const PAYMENT_STATUSES = new Set([
  "not_paid",
  "awaiting",
  "authorized",
  "partially_authorized",
  "captured",
  "partially_captured",
  "partially_refunded",
  "refunded",
  "canceled",
  "requires_action",
])

/** An address as a comparison key: trimmed, lower case. */
export const emailKey = (value: string | null | undefined): string => (value ?? "").trim().toLowerCase()

const pickupPointOf = (data: Record<string, unknown> | null | undefined) => {
  // the MPL point too (card 0588e52b): the fulfillment provider stores its name and address the same way
  for (const key of ["foxpost_pickup_point", "gls_pickup_point", "mpl_pickup_point"]) {
    const point = data?.[key] as { name?: unknown; address?: unknown } | undefined
    if (point && typeof point.name === "string" && point.name !== "")
      return {
        name: point.name,
        address: typeof point.address === "string" ? point.address : "",
      }
  }
  return null
}

const iso = (value: Date | string | null): string | null => {
  if (value === null) return null
  const at = new Date(value)
  return Number.isNaN(at.getTime()) ? null : at.toISOString()
}

export const guestProblemReports = (stored: readonly StoredProblemReport[]): GuestProblemReport[] =>
  [...stored]
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    .map((report) => ({
      id: report.id,
      kind: report.kind,
      created_at: new Date(report.created_at).toISOString(),
      stage: report.status === "pulled" ? ("in_progress" as const) : ("received" as const),
    }))

export const guestWithdrawals = (stored: readonly StoredWithdrawal[]): GuestWithdrawal[] =>
  [...stored]
    .sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || String(a.id).localeCompare(String(b.id)),
    )
    .map((row) => ({
      id: row.id,
      created_at: new Date(row.created_at).toISOString(),
      item_ids: Array.isArray(row.item_ids) ? [...row.item_ids] : [],
    }))

const BALANCE_REFERENCE = /^[A-Za-z0-9][A-Za-z0-9/._-]{0,39}$/

/** The stored advance proforma number (`BALANCE_REFERENCE_KEY`), when it is one; anything else is not shown. */
const balanceReferenceOf = (metadata: Record<string, unknown> | null): string | null => {
  const raw = metadata?.[BALANCE_REFERENCE_KEY]
  return typeof raw === "string" && BALANCE_REFERENCE.test(raw) ? raw : null
}

/** The customer-safe shape of one order. Every field is named: nothing else of the source passes. */
export const guestOrderView = (
  source: GuestOrderSource,
  status: GuestOrderStatus | null,
  reports: readonly StoredProblemReport[] = [],
  withdrawals: readonly StoredWithdrawal[] = [],
  liveAnimal = false,
  refunds: OrderRefundPart[] | undefined = undefined,
  extra: { cancelledBeforeDispatch?: boolean; invoiceAvailable?: boolean } = {},
): GuestOrderView => ({
  display_id: source.display_id,
  created_at: iso(source.created_at),
  total: source.total,
  currency_code: source.currency_code,
  payment_status: source.payment_status && PAYMENT_STATUSES.has(source.payment_status) ? source.payment_status : null,
  payment_kind: guestPaymentKind(source, status),
  outstanding: source.outstanding ?? null,
  balance_reference: source.outstanding != null ? balanceReferenceOf(source.metadata) : null,
  business_status: status,
  items: source.items.map((item) => ({
    id: item.id,
    title: item.title,
    quantity: item.quantity,
    total: item.total,
    ...(item.original_total === undefined ? {} : { original_total: item.original_total }),
    ...(item.cod_fee ? { cod_fee: true as const } : {}),
  })),
  ...(source.order_status === "canceled" ? { canceled: true as const } : {}),
  ...(source.discount ? { discount: source.discount } : {}),
  ...(source.gift_card ? { gift_card: source.gift_card } : {}),
  ...(source.points_credit ? { points_credit: source.points_credit } : {}),
  ...(source.refunded ? { refunded: source.refunded } : {}),
  ...(refunds ? { refunds } : {}),
  ...(source.refund_facts && heldWithShippedOrder(source.refund_facts, status?.status ?? null)
    ? { payment_on_shipped_order: true as const }
    : {}),
  ...(extra.cancelledBeforeDispatch ? { cancelled_before_dispatch: true as const } : {}),
  ...(extra.invoiceAvailable === undefined ? {} : { invoice_available: extra.invoiceAvailable }),
  shipping: source.shipping_method
    ? {
        ...(source.shipping_method.amount === undefined ? {} : { amount: source.shipping_method.amount }),
        ...(source.shipping_method.original_amount === undefined
          ? {}
          : { original_amount: source.shipping_method.original_amount }),
        method_name: source.shipping_method.name,
        ...(source.shipping_method.text_key ? { method_name_key: source.shipping_method.text_key } : {}),
        ...(source.shipping_method.fixed_name ? { method_name_fixed: source.shipping_method.fixed_name } : {}),
        pickup_point: pickupPointOf(source.shipping_method.data),
        store_pickup: source.shipping_method.store_pickup,
      }
    : null,
  tracking: trackingOf(source.metadata),
  problem_reports: guestProblemReports(reports),
  withdrawals: guestWithdrawals(withdrawals),
  live_animal: liveAnimal,
})

export type GuestOrderDeps = {
  findByDisplayId(displayId: number): Promise<GuestOrderSource | null>
  /** The other orders of the cart the order was placed from (not the order itself). */
  siblingsOf(orderId: string): Promise<GuestOrderSource[]>
  statusOf(orderId: string): Promise<GuestOrderStatus | null>
  /** The problem reports filed for the order. */
  problemReportsOf(orderId: string): Promise<StoredProblemReport[]>
  /** The withdrawal declarations made for the order. */
  withdrawalsOf(orderId: string): Promise<StoredWithdrawal[]>
  /** Whether the order holds a live animal (false when it cannot be read: the page then offers the button). */
  liveAnimalOf(orderId: string): Promise<boolean>
  /** What goes back to the customer of a called-off order, by means of payment; `undefined` when there is nothing to say. */
  refundsOf(source: GuestOrderSource, businessStatus: string | null): Promise<OrderRefundPart[] | undefined>
  /** Whether a called-off order was called off before anything left the shop (false when it cannot be read). */
  cancelledBeforeDispatchOf(orderId: string): Promise<boolean>
  /** Whether the OS has an invoice of the order to download; `undefined` when it cannot be asked. */
  invoiceAvailableOf(orderId: string): Promise<boolean | undefined>
}

/**
 * THE ORDER'S OWN ID, for a thing the guest asks of ONE order (the invoice link): the same pair as the lookup, the same ONE
 * answer for every miss. Nothing of the order leaves with it but its id, and only to the shop's own servers.
 */
export const findGuestOrderId = async (
  input: { displayId: number; email: string },
  deps: Pick<GuestOrderDeps, "findByDisplayId">,
): Promise<string | null> => {
  const wanted = emailKey(input.email)
  if (wanted === "" || !Number.isSafeInteger(input.displayId) || input.displayId <= 0) return null
  const order = await deps.findByDisplayId(input.displayId)
  return order && emailKey(order.email) === wanted ? order.id : null
}

/** The requested order first, then its cart-mates; `null` is the one answer for every miss. */
export const lookupGuestOrders = async (
  input: { displayId: number; email: string },
  deps: GuestOrderDeps,
): Promise<GuestOrderView[] | null> => {
  const wanted = emailKey(input.email)
  if (wanted === "" || !Number.isSafeInteger(input.displayId) || input.displayId <= 0) return null
  const order = await deps.findByDisplayId(input.displayId)
  if (!order || emailKey(order.email) !== wanted) return null
  const siblings = (await deps.siblingsOf(order.id))
    .filter((sibling) => sibling.id !== order.id && emailKey(sibling.email) === wanted)
    .sort((a, b) => Number(a.display_id) - Number(b.display_id))
  return Promise.all(
    [order, ...siblings].map(async (source) => {
      const status = await deps.statusOf(source.id)
      const business = status?.status ?? null
      // a live order costs no extra read: its invoice button answers by itself, and the OS limits how often it can be asked
      const calledOff = isCalledOff({ status: source.order_status }, business)
      const [reports, withdrawals, liveAnimal, refunds, cancelledBeforeDispatch, invoiceAvailable] = await Promise.all([
        deps.problemReportsOf(source.id),
        deps.withdrawalsOf(source.id),
        deps.liveAnimalOf(source.id),
        deps.refundsOf(source, business),
        calledOff ? deps.cancelledBeforeDispatchOf(source.id) : false,
        calledOff ? deps.invoiceAvailableOf(source.id) : undefined,
      ])
      return guestOrderView(source, status, reports, withdrawals, liveAnimal, refunds, {
        cancelledBeforeDispatch,
        invoiceAvailable,
      })
    }),
  )
}
