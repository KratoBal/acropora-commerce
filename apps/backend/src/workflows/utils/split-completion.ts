import { MedusaError } from "@medusajs/framework/utils"

import { CARD_MINIMUM_MESSAGE, isBelowCardMinimum } from "./card-minimum"
import { refuseUnseenTotal } from "./cart-price-guard"
import type { CodeUses } from "./split-code-uses"
import { parseOrderLocale, STOREFRONT_LOCALE_KEY } from "./order-locale"
import {
  STRIPE_JOINED_KEY,
  STRIPE_JOINT_KEY,
  STRIPE_SHARE_KEY,
} from "../../modules/stripe-capture/share"
import { errorText } from "./error-text"

/**
 * THE SPLIT COMPLETION (P4-2a2): one mixed cart becomes two orders.
 *
 * Balázs, 2026-09-29: a cart with live animals and other items is placed in one
 * step and becomes two orders the customer sees: the shipped one and a pickup
 * one (collected and paid in the shop). The pickup-only lines are chosen by
 * `pickupSplit` (P4-2a1).
 *
 * The order of the steps is the design:
 *
 * 1. The pickup lines move to their own cart, linked both ways in metadata.
 * 2. That cart gets the store pickup and payment in the shop; the shipped cart
 *    keeps the payment the customer chose, re-created because moving lines
 *    changes its total and Medusa then deletes its payment session.
 * 3. The shipped cart is completed FIRST. If that fails, the lines move back
 *    and nothing is left half done: the customer is where they were.
 * 4. Then the pickup cart. If that fails, the shipped order stands; the answer
 *    names the pickup cart as pending, and calling again finishes it.
 * 5. The two orders are linked both ways in metadata.
 *
 * Every step is safe to run again: a second call after any failure picks up
 * from the state it finds, and never makes a third cart or a second order.
 * An emptied pickup cart left linked by a refused placement is reused while
 * the cart still has pickup lines, and unlinked once it has none
 * (`dropEmptiedPickupLink`).
 *
 * The Medusa calls sit behind `SplitOperations`, so this order can be tested
 * without a database; the wrappers are in `split-completion-operations.ts`.
 */

export const PICKUP_CART_METADATA_KEY = "acropora_pickup_cart_id"
export const PARENT_CART_METADATA_KEY = "acropora_parent_cart_id"
export const PICKUP_ORDER_METADATA_KEY = "acropora_pickup_order_id"
export const PARENT_ORDER_METADATA_KEY = "acropora_parent_order_id"

/**
 * THE ÁSZF ACCEPTANCE TRAVELS TO THE PICKUP CART (card 4a2b252d; barracuda's
 * measurement, 5371). The storefront writes it on the cart before the payment
 * starts (`aszf_elfogadas`: time, version, document, the same record as at
 * registration). Medusa copies a cart's metadata onto its order
 * (`completeCartWorkflow`, core-flows 2.20.1 complete-cart.js:454), so the
 * shipped order has it; the pickup cart is created here, and got only its
 * parent's id, so the live-animal order was placed without the record.
 */
export const ASZF_METADATA_KEY = "aszf_elfogadas"

/**
 * The pickup cart's metadata: its parent, the parent's ÁSZF acceptance if
 * there is one, and the language the customer ordered in (both orders of a
 * mixed cart get their mails in it; order-locale.ts).
 */
export const pickupCartMetadata = (
  parentId: string,
  parentMetadata: Record<string, unknown> | null | undefined
): Record<string, unknown> => ({
  [PARENT_CART_METADATA_KEY]: parentId,
  ...(parentMetadata?.[ASZF_METADATA_KEY] !== undefined
    ? { [ASZF_METADATA_KEY]: parentMetadata[ASZF_METADATA_KEY] }
    : {}),
  ...(parseOrderLocale(parentMetadata?.[STOREFRONT_LOCALE_KEY])
    ? { [STOREFRONT_LOCALE_KEY]: parentMetadata?.[STOREFRONT_LOCALE_KEY] }
    : {}),
})

/**
 * The code in the refusal's message when the split would change the discount;
 * the storefront shows the customer what to do on it.
 */
export const SPLIT_DISCOUNT_CHANGED = "split_discount_changed"

export type SplitLine = {
  id: string
  variant_id: string | null
  quantity: number
  metadata?: Record<string, unknown> | null
}

export type SplitCart = {
  id: string
  completed_at: string | Date | null
  /** The order made from this cart, once completed. */
  order_id: string | null
  /** The cart's order has been canceled. */
  order_canceled?: boolean
  metadata: Record<string, unknown> | null
  items: SplitLine[]
  /** The provider of the payment session the customer chose, if any. */
  payment_provider_id: string | null
  /** The intent of that session, when it is a Stripe one. */
  payment_intent_id?: string | null
  /**
   * The cart's promotion codes that also go on the pickup cart
   * (`pickupPromoCodes`); the shipped cart keeps all of its own.
   */
  pickup_promo_codes: string[]
  has_shipping_method: boolean
  /**
   * The cart's payment is a Stripe PaymentIntent shared with the other cart of
   * the split (P4-3c): the lines were split before the payment started.
   */
  shared_payment: boolean
}

/** A promotion on the cart, as far as the split needs it. */
export type CartPromotion = {
  code: string | null
  /** `application_method.type`: "percentage" or "fixed". */
  type: string | null
  /** `application_method.allocation`: "each" (per item) or "across" (the whole target once). */
  allocation: string | null
}

/**
 * THE CODES THAT MAY GO ON THE PICKUP CART TOO: only those that divide with the
 * lines, so the two orders together get what the one cart would have got.
 *
 * Measured on stage, 2026-09-29, with the same lines in one cart and split in
 * two: a 10% code gave 950 Ft whole and 100 + 850 split. A fixed cart-level
 * code (fixed, across) gave 635 Ft whole and 635 on EACH part: applied to
 * both carts, it is taken twice. A fixed per-item code (each) divides like a
 * percentage one. So a fixed "across" code stays on the shipped cart only.
 */
export const pickupPromoCodes = (promotions: CartPromotion[]): string[] =>
  promotions
    .filter((promotion) => promotion.type === "percentage" || promotion.allocation === "each")
    .map((promotion) => promotion.code)
    .filter((code): code is string => typeof code === "string" && code.length > 0)

export type SplitOperations = {
  loadCart(cartId: string): Promise<SplitCart | null>
  /** The cart no longer names a pickup cart (`dropEmptiedPickupLink`). */
  unlinkPickupCart(cartId: string): Promise<void>
  /** The lines that go to the pickup order (`pickupSplit`), by line id. */
  splitLineIds(cartId: string): Promise<string[]>
  /** A new cart like `from` (customer, region, addresses), linked both ways. */
  createPickupCart(from: SplitCart): Promise<string>
  addLines(cartId: string, lines: SplitLine[]): Promise<void>
  deleteLines(cartId: string, lineIds: string[]): Promise<void>
  /** Applies the codes that are valid on the cart; the others are skipped. */
  applyPromotions(cartId: string, codes: string[]): Promise<void>
  setStorePickup(cartId: string): Promise<void>
  /** The cart's discount total, as Medusa computes it now. */
  discountTotal(cartId: string): Promise<number>
  /**
   * The products among these lines that are NOT on the store pickup option's
   * shipping profile, by product id. Medusa refuses to complete a cart whose
   * lines have no matching shipping method; checked before anything moves.
   */
  pickupProfileGaps(lines: SplitLine[]): Promise<string[]>
  /** A payment session with this provider, and its fee lines in line with it. */
  ensurePayment(cartId: string, providerId: string): Promise<void>
  complete(cartId: string): Promise<string>
  /** The order was closed as unsuccessful (`closed-unsuccessfully.ts`). */
  closedUnsuccessfully(orderId: string): Promise<boolean>
  /** Writes on the pickup cart which codes discount it, right after the split. */
  recordPickupCodes(pickupCartId: string): Promise<void>
  /**
   * ONE PURCHASE IS ONE USE OF A CODE (card 5e0756d5). Medusa counts a use per
   * order, so a single-use code taken by the shipped order is exhausted for
   * the pickup cart, and the next re-pricing drops it. Gives back the use for
   * the codes written at the split, keeps their discount on the pickup cart,
   * and throws when that cannot be done (`split-code-uses.ts`).
   */
  releaseSharedCodeUses(shippedCartId: string, pickupCartId: string, sharedPayment: boolean): Promise<CodeUses>
  /**
   * Re-prices the cart at the moment the order is placed or the card payment is started, and throws `CART_PRICE_CHANGED_CODE` when any
   * line's price moved (a sale ended or started since the customer's last cart operation: `cart-price-guard.ts`).
   */
  refreshPrices(cartId: string): Promise<void>
  /** The cart's total, as Medusa computes it now. */
  cartTotal(cartId: string): Promise<number>
  linkOrders(parentOrderId: string, pickupOrderId: string): Promise<void>
  warn(message: string): void
  /**
   * Runs `job` alone for this cart: a second call waits for the first and
   * finds the state it left (`SPLIT_LOCK_KEY`).
   */
  withLock<T>(cartId: string, job: () => Promise<T>): Promise<T>
  /** Deletes the cart's payment sessions (the customer is changing method). */
  clearPayment(cartId: string): Promise<void>
  /** The lock Medusa's cart completion takes (keyed by the cart id): while held, no order can be made of the cart. */
  withCartLock<T>(cartId: string, job: () => Promise<T>): Promise<T>
}

/**
 * ONE SPLIT AT A TIME PER CART. A double click on "place order" or "pay", or
 * the order-placed subscriber running while the storefront completes the
 * split, would otherwise run two splits of the same cart at once: both find no pickup
 * cart, both create one, and the lines end up spread over three carts.
 * Medusa's own completion locks the cart id itself; the moves around it are
 * ours, so they take their own key (a different one: holding the cart id
 * here would block Medusa's completion inside it).
 */
export const SPLIT_LOCK_KEY = (cartId: string) => `split:${cartId}`

/**
 * The time the cancel of the cart's order was let through (`parent-cancel.ts`
 * writes it, under this lock). Short-lived: it covers the gap until the order's
 * own `canceled_at` is there, and a cancel that fails after it leaves nothing
 * to clean up.
 */
export const PARENT_CANCEL_METADATA_KEY = "acropora_parent_cancel_at"
export const CANCEL_MARK_MINUTES = 10

export const cancelPendingOn = (
  metadata: Record<string, unknown> | null | undefined,
  now: Date = new Date()
): boolean => {
  const at = Date.parse(String(metadata?.[PARENT_CANCEL_METADATA_KEY] ?? ""))
  return Number.isFinite(at) && now.getTime() - at < CANCEL_MARK_MINUTES * 60_000
}

export type SplitResult = {
  /** The shipped order first, then the pickup order. */
  order_ids: string[]
  /** Set when the shipped order exists but the pickup order does not yet. */
  pending_pickup_cart_id: string | null
}

const pickupCartIdOf = (cart: SplitCart): string | null => {
  const id = cart.metadata?.[PICKUP_CART_METADATA_KEY]
  return typeof id === "string" && id ? id : null
}

/** Lines of `from` whose variant is not yet on `to` (a repeated move adds nothing twice). */
const linesMissingOn = (lines: SplitLine[], to: SplitCart): SplitLine[] => {
  const present = new Set(to.items.map((line) => line.variant_id))
  return lines.filter((line) => !present.has(line.variant_id))
}

const mustLoad = async (ops: SplitOperations, cartId: string) => {
  const cart = await ops.loadCart(cartId)

  if (!cart) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Cart with id ${cartId} was not found`
    )
  }

  return cart
}

/**
 * THE PICKUP CART THE SHIPPED CART NAMES, CHECKED FROM BOTH SIDES (audit A4).
 * The id on the shipped cart's metadata decides which OTHER cart lines move
 * into and out of, and which cart is completed next; the client could once
 * write it (refuse-client-cart-metadata.ts closes that). The net under it:
 * the named cart must name this one back as its parent, as `createPickupCart`
 * wrote it. Otherwise nothing moves.
 */
const linkedPickupCartId = async (ops: SplitOperations, cart: SplitCart): Promise<string | null> => {
  const id = pickupCartIdOf(cart)
  if (!id) return null
  const pickup = await mustLoad(ops, id)
  if (pickup.metadata?.[PARENT_CART_METADATA_KEY] !== cart.id) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `Cart ${id} is named as the pickup cart of ${cart.id}, but does not name it back`
    )
  }
  return id
}

/**
 * THE LEFTOVER OF A REFUSED PLACEMENT (card 2dbd6e5f): the lines went back and
 * the emptied pickup cart stayed linked. With nothing to split and nothing in
 * it, there is no pickup part: the link goes, and the cart is placed like any
 * other. Measured on the test shop 2026-12-26, after the customer dropped the
 * pickup item: a card was started and then refused ("starts split; this one
 * was not"), and cash on delivery made an order that waited for a pickup order
 * from an empty cart.
 */
const dropEmptiedPickupLink = async (
  ops: SplitOperations,
  cartId: string,
  pickupId: string | null,
  hasPickupLines: boolean
): Promise<string | null> => {
  if (!pickupId || hasPickupLines) return pickupId
  const pickup = await mustLoad(ops, pickupId)
  if (pickup.completed_at || pickup.items.length) return pickupId
  await ops.unlinkPickupCart(cartId)
  return null
}

/**
 * The pickup cart's payment: the shared PaymentIntent when the split was
 * paid together (P4-3c), otherwise payment in the shop.
 */
const pickupProviderOf = (pickup: SplitCart, payAtStoreProviderId: string) =>
  pickup.shared_payment && pickup.payment_provider_id
    ? pickup.payment_provider_id
    : payAtStoreProviderId

const finishPickup = async (
  ops: SplitOperations,
  parentOrderId: string,
  parentCartId: string,
  pickupCartId: string,
  payAtStoreProviderId: string
): Promise<SplitResult> => {
  let uses: CodeUses | null = null
  try {
    const pickup = await mustLoad(ops, pickupCartId)
    uses = await ops.releaseSharedCodeUses(parentCartId, pickupCartId, pickup.shared_payment)
    await ops.ensurePayment(pickupCartId, pickupProviderOf(pickup, payAtStoreProviderId))
    // the payment step re-prices too: without the discount there is no pickup order
    await uses.assertDiscounted()
    const pickupOrderId = await ops.complete(pickupCartId)
    // the pickup order's completion counted the use again
    uses = null
    await ops.linkOrders(parentOrderId, pickupOrderId)
    return { order_ids: [parentOrderId, pickupOrderId], pending_pickup_cart_id: null }
  } catch (error) {
    await uses?.takeBack()
    ops.warn(
      `Split completion: the shipped order ${parentOrderId} exists, the pickup cart ${pickupCartId} is not completed yet: ${
        errorText(error)
      }`
    )
    return { order_ids: [parentOrderId], pending_pickup_cart_id: pickupCartId }
  }
}

export type SplitCompletionConfig = {
  payAtStoreProviderId: string
  /**
   * The online card providers (`ACROPORA_PP_ONLINE_CARD`). A card payment is
   * confirmed before completion; the split below re-creates the shipped cart's
   * session, which would discard it. A card pays a split only together, started
   * split (the PAID TOGETHER branch).
   */
  onlineCardProviderIds: readonly string[]
  /**
   * The total beside the button the customer pressed (`refuseUnseenTotal`). Left out where nobody pressed one (an
   * `order.placed` subscriber, the 3-D Secure return): there is no page to compare with.
   */
  seenTotal?: number | null
}

/**
 * The payment a placement nobody pressed is for (card b3ac8a37): the return
 * from 3-D Secure places the order by itself, for the intent the customer
 * confirmed and no other.
 */
export type ExpectedPayment = { paymentIntent: string }

/** The marker the storefront reads: nothing was placed, and nothing may be released for it. */
export const PAYMENT_CHANGED = "payment_changed: the cart's payment is not the confirmed one, so it was not placed"

export const completeSplitCart = (
  cartId: string,
  ops: SplitOperations,
  config: SplitCompletionConfig,
  expected?: ExpectedPayment
): Promise<SplitResult> => ops.withLock(cartId, () => completeSplitCartLocked(cartId, ops, config, expected))

/** The marker the storefront reads: it redraws the cart, says what happened, and asks for the button again. */
export const PICKUP_LINES_CAME_BACK = "pickup_lines_back: the pickup items are back in the cart, so it was not placed"

const completeSplitCartLocked = async (
  cartId: string,
  ops: SplitOperations,
  config: SplitCompletionConfig,
  expected?: ExpectedPayment
): Promise<SplitResult> => {
  const cart = await mustLoad(ops, cartId)

  // the pickup half of a mixed cart is finished through the cart it belongs to:
  // placed by its own id it would become an order linked to nothing
  if (cart.metadata?.[PARENT_CART_METADATA_KEY]) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Ez a kosár egy vegyes rendelés bolti átvételes része: önmagában nem adható le."
    )
  }

  // read under the split's lock: another tab may have chosen another way to pay since the confirmation. A cart that is
  // already an order is only answered with it, below.
  if (expected && !cart.completed_at) {
    const card = !!cart.payment_provider_id && config.onlineCardProviderIds.includes(cart.payment_provider_id)
    if (!card || cart.payment_intent_id !== expected.paymentIntent) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, PAYMENT_CHANGED)
    }
  }

  let pickupCartId = await linkedPickupCartId(ops, cart)

  // A REPEATED CALL after the shipped order was made: only the pickup part is
  // left, if anything.
  if (cart.completed_at) {
    if (!cart.order_id) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Cart ${cartId} is completed but has no order`
      )
    }
    // a shared payment holds the pickup part on the card: its link stays for a person (the OS lists it)
    if (!cart.shared_payment) {
      pickupCartId = await dropEmptiedPickupLink(ops, cartId, pickupCartId, false)
    }
    if (!pickupCartId) {
      return { order_ids: [cart.order_id], pending_pickup_cart_id: null }
    }
    const pickup = await mustLoad(ops, pickupCartId)
    if (pickup.completed_at && pickup.order_id) {
      await ops.linkOrders(cart.order_id, pickup.order_id)
      return {
        order_ids: [cart.order_id, pickup.order_id],
        pending_pickup_cart_id: null,
      }
    }
    // a canceled shipped order gets no pickup order (`parent-cancel.ts`), nor one closed without a cancel
    if (cart.order_canceled || cancelPendingOn(cart.metadata) || (await ops.closedUnsuccessfully(cart.order_id))) {
      return { order_ids: [cart.order_id], pending_pickup_cart_id: null }
    }
    return finishPickup(ops, cart.order_id, cartId, pickupCartId, config.payAtStoreProviderId)
  }

  // THE SHARED PAYMENT DIED AND THE CART STAYED SPLIT (measured: back from the bank, then cash on delivery): placing now would
  // make the shipped order without the pickup lines, and a pickup order that can never be paid. They come back, nothing is
  // placed, and the buyer sees the whole cart again.
  if (pickupCartId && !cart.shared_payment) {
    const pickup = await mustLoad(ops, pickupCartId)
    if (!pickup.completed_at && leftBehind(cart, pickup) && (await rejoinSharedSplitUnderLock(cartId, ops)).rejoined) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, PICKUP_LINES_CAME_BACK)
    }
  }

  // THE PRICES AT THE MOMENT OF PLACING (card ae3b5c4d): an ended or started sale must not be charged at the old price. A card payment
  // was re-priced when it STARTED (`startCardPayment`, before the intent and the hold), and what the customer confirmed on the card is
  // what is held: a refresh here would drop the confirmed session, so the card path is left to its own check. Every other method
  // (cash on delivery, pay at the shop, transfer, store pickup) has no intent, and this is where its prices are checked.
  const cardConfirmed =
    !!cart.payment_provider_id && config.onlineCardProviderIds.includes(cart.payment_provider_id)

  if (!cardConfirmed) {
    await ops.refreshPrices(cartId)

    // both halves, when an earlier attempt left the cart split
    if (typeof config.seenTotal === "number") {
      const due = (await ops.cartTotal(cartId)) + (pickupCartId ? await ops.cartTotal(pickupCartId) : 0)
      try {
        refuseUnseenTotal(config.seenTotal, due)
      } catch (error) {
        if (await leftOverLinesBack(ops, cart, pickupCartId)) {
          throw new MedusaError(MedusaError.Types.NOT_ALLOWED, PICKUP_LINES_CAME_BACK)
        }
        throw error
      }
    }
  }

  const splitIds = new Set(await ops.splitLineIds(cartId))
  const pickupLines = cart.items.filter((line) => splitIds.has(line.id))

  // a shared payment is for these two carts as they are: it is refused below, not unlinked
  if (!cart.shared_payment) {
    pickupCartId = await dropEmptiedPickupLink(ops, cartId, pickupCartId, pickupLines.length > 0)
  }

  // NOTHING TO SPLIT, and no earlier split waiting: an ordinary completion.
  if (!pickupLines.length && !pickupCartId) {
    return {
      order_ids: [await ops.complete(cartId)],
      pending_pickup_cart_id: null,
    }
  }

  // The customer's payment choice is read from the cart, never sent by the
  // client: the shipped cart keeps what was chosen at checkout.
  const providerId = cart.payment_provider_id

  // PAID TOGETHER (P4-3c): the lines were split before the payment started,
  // and one PaymentIntent covers both carts. Nothing moves now, and a failure
  // moves nothing back: the payment belongs to these two carts as they are,
  // and the next call completes them.
  if (cart.shared_payment && providerId) {
    if (pickupLines.length || !pickupCartId) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "The cart changed after its shared payment started, so it was not placed"
      )
    }
    await ops.ensurePayment(cartId, providerId)
    const parentOrderId = await ops.complete(cartId)
    return finishPickup(ops, parentOrderId, cartId, pickupCartId, config.payAtStoreProviderId)
  }

  if (!providerId) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "No payment method is selected for the shipped part"
    )
  }

  // Checked before anything moves (see SplitCompletionConfig): a card chosen for
  // the whole cart cannot survive the split.
  if (config.onlineCardProviderIds.includes(providerId)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "A card payment for a cart with pickup-only items starts split; this one was not"
    )
  }

  // Checked before anything moves: without payment in the shop the pickup
  // order could never be completed, and the lines would sit split.
  if (!config.payAtStoreProviderId) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Payment in the shop is not configured, so the pickup order cannot be made"
    )
  }

  const pickupId = await moveToPickupCart(ops, cart, pickupLines, pickupCartId)
  await ops.ensurePayment(cartId, providerId)

  let parentOrderId: string

  try {
    parentOrderId = await ops.complete(cartId)
  } catch (error) {
    await movePickupLinesBack(ops, cartId, pickupId)
    throw error
  }

  return finishPickup(ops, parentOrderId, cartId, pickupId, config.payAtStoreProviderId)
}

/**
 * Steps 1 and 2: the pickup lines to their own cart, with the dividing codes
 * and the store pickup. Used by the completion and by the shared card payment
 * (P4-3c), which splits before the payment starts.
 */
const moveToPickupCart = async (
  ops: SplitOperations,
  cart: SplitCart,
  pickupLines: SplitLine[],
  pickupCartId: string | null
): Promise<string> => {
  // THE PICKUP ORDER MUST BE POSSIBLE BEFORE THE FIRST ORDER IS MADE (measured
  // on stage, 2026-09-29: a pickup product without a shipping profile let the
  // shipped order through and left the pickup cart pending). A gap known in
  // advance now refuses the placement with nothing moved.
  const gaps = pickupLines.length ? await ops.pickupProfileGaps(pickupLines) : []

  if (gaps.length) {
    ops.warn(
      `Split completion refused for ${cart.id}: not on the store pickup's shipping profile: ${gaps.join(", ")}`
    )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Some pickup items cannot be collected in the shop yet, so the order was not placed"
    )
  }

  // THE DISCOUNT MAY NOT CHANGE BY SPLITTING (acrobot's decision, 2026-09-29,
  // after measuring on stage): Medusa computes promotions per cart, so an
  // automatic cart-level promotion lands on BOTH carts, and a code whose rule
  // only the whole cart meets (a minimum, or a target on the pickup items)
  // lands on neither. Measured before and after the move; on a difference the
  // lines go back and the placement stops.
  //
  // NOTE FOR WHOEVER ADDS AN AUTOMATIC PROMOTION: an automatic fixed
  // cart-level promotion changes the discount of EVERY mixed cart, so every
  // mixed cart would be refused here. Stage has none today
  // (measured 2026-09-29).
  const discountBefore = pickupLines.length ? await ops.discountTotal(cart.id) : null

  const pickupId = pickupCartId ?? (await ops.createPickupCart(cart))
  const pickup = await mustLoad(ops, pickupId)

  if (pickupLines.length) {
    await ops.addLines(pickupId, linesMissingOn(pickupLines, pickup))
    await ops.deleteLines(
      cart.id,
      pickupLines.map((line) => line.id)
    )
  }

  if (cart.pickup_promo_codes.length) {
    await ops.applyPromotions(pickupId, cart.pickup_promo_codes)
  }
  if (!pickup.has_shipping_method) {
    await ops.setStorePickup(pickupId)
  }

  if (discountBefore !== null) {
    const discountAfter = (await ops.discountTotal(cart.id)) + (await ops.discountTotal(pickupId))

    // Under 1 Ft is the rounding of two carts, not a different discount.
    if (Math.abs(discountAfter - discountBefore) >= 1) {
      ops.warn(
        `Split refused for ${cart.id}: the discount would be ${discountAfter} split, ${discountBefore} whole`
      )
      await movePickupLinesBack(ops, cart.id, pickupId)
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `${SPLIT_DISCOUNT_CHANGED}: the discount changes when this cart is split into two orders, so nothing was placed`
      )
    }
  }

  await ops.recordPickupCodes(pickupId)

  return pickupId
}

/**
 * Back to where the customer was: the pickup lines return to the cart they
 * chose them in. The emptied pickup cart stays linked and is reused by the
 * next attempt.
 */
export const movePickupLinesBack = async (
  ops: SplitOperations,
  cartId: string,
  pickupId: string
) => {
  const now = await mustLoad(ops, pickupId)
  const main = await mustLoad(ops, cartId)
  await ops.addLines(cartId, linesMissingOn(now.items, main))
  await ops.deleteLines(
    pickupId,
    now.items.map((line) => line.id)
  )
}

/**
 * A SPLIT LEFT OVER FROM A PLACEMENT THAT FAILED, AND WHOSE LINES COULD NOT GO BACK EITHER (card ba79dbbe). The page, once refreshed, shows
 * the shipped half only, while both halves are due: the customer would be stopped at every press, with the same sentence. So a total that
 * does not match is the moment to try again: the lines come back, nothing is placed or held, and the page shows the whole cart.
 *
 * A shared payment is left alone: its split belongs to it (`rejoinAndClearSharedSplit`). True when they came back; a failure is logged, and the next press tries again.
 */
const leftOverLinesBack = async (ops: SplitOperations, cart: SplitCart, pickupCartId: string | null): Promise<boolean> => {
  if (!pickupCartId || cart.shared_payment) return false
  const pickup = await mustLoad(ops, pickupCartId)
  if (pickup.completed_at || pickup.shared_payment || !pickup.items.length) return false
  try {
    await movePickupLinesBack(ops, cart.id, pickupCartId)
  } catch (error) {
    // said here only: the customer keeps the answer about the total, and the page redraws
    ops.warn(
      `The left-over split of ${cart.id} (pickup cart ${pickupCartId}) could not be undone: ${errorText(error)}`
    )
    return false
  }
  return true
}

/**
 * The products whose shipping profile is not the store pickup's, from the
 * variant rows of the pickup lines. A variant without a product row, or a
 * product without a profile, is a gap too: Medusa would refuse it the same way.
 */
export const shippingProfileGaps = (
  variants: {
    id: string
    product?: { id?: string | null; shipping_profile?: { id?: string | null } | null } | null
  }[],
  variantIds: (string | null)[],
  pickupProfileId: string | null
): string[] => {
  const byId = new Map(variants.map((variant) => [variant.id, variant]))
  const gaps = new Set<string>()

  for (const variantId of variantIds) {
    const variant = variantId ? byId.get(variantId) : undefined

    // An unknown pickup profile (null) differs from every real profile id, so
    // it needs no clause of its own: every line is then a gap (measured by the
    // calibration, where a separate clause changed nothing).
    if (!variant || variant.product?.shipping_profile?.id !== pickupProfileId) {
      // The product when known; otherwise the variant, so the log still says
      // which line it was.
      gaps.add(variant?.product?.id ?? `variant ${variantId ?? "(none)"}`)
    }
  }

  return Array.from(gaps)
}


export type SharedPaymentOperations = SplitOperations & {
  /**
   * A new payment session with this data; the provider's facts it got, read
   * from the session data under `factsKey`; a session that carries no such
   * facts (a cart that is not split) gives its own client secret as
   * `clientSecret` (`sessionStartFacts`).
   */
  startPayment(
    cartId: string,
    providerId: string,
    data: Record<string, unknown>,
    factsKey: string
  ): Promise<Record<string, unknown>>
  /** Removes the cash-on-delivery fee lines, if any: a card payment owes none. */
  dropCashOnDeliveryFee(cartId: string): Promise<void>
}

export type SharedPaymentStart = {
  /** The joint intent's client secret, to confirm the card with. */
  client_secret?: string | null
  total: number
  shipped_total: number
  pickup_total: number
  pickup_cart_id: string | null
}

/**
 * HOW THE CARD PROVIDER SHARES ONE PAYMENT BETWEEN A SPLIT'S TWO CARTS: where
 * its facts are on the session data, and the data that starts the shared
 * payment on the shipped cart (`joint`) and joins it from the pickup cart
 * (`joined`). Stripe, the only card provider (Balázs, 2026-10-05).
 */
export type CardShare = {
  factsKey: string
  joint: (total: number) => Record<string, unknown>
  joined: (facts: Record<string, unknown>) => Record<string, unknown>
  /** A cart that is not split: its own intent, set up like the joint one. */
  plain: () => Record<string, unknown>
}

export const STRIPE_SHARE: CardShare = {
  factsKey: STRIPE_SHARE_KEY,
  // card only: the storefront's deferred card field asks for card alone
  joint: (total) => ({ [STRIPE_JOINT_KEY]: { total }, payment_method_types: ["card"] }),
  joined: (facts) => ({ [STRIPE_JOINED_KEY]: facts }),
  // card only, as the deferred card field asks (acrobot 26333: the plain cart
  // takes the same deferred path as the mixed one)
  plain: () => ({ payment_method_types: ["card"] }),
}

export type CardStartConfig = {
  providerId: string
  share: CardShare
  /** `false`: a cart that would be split is refused (the Stripe lock). */
  allowSplit?: boolean
  /** The total beside the button the customer pressed; null (the page did not say) starts no payment (`refuseUnseenTotal`). */
  seenTotal: number | null
}

/**
 * THE CARD PAYMENT STARTS HERE (P4-3c): a cart that is not split gets one
 * PaymentIntent for itself; a mixed cart is split first (below).
 *
 * The cash-on-delivery fee goes first, so a customer who switched from cash on
 * delivery is not charged it by card, and the intent's amount is final.
 *
 * ONE CARD PAYMENT FOR BOTH ORDERS OF A MIXED CART (P4-3c, variant B).
 *
 * The lines are split BEFORE the payment starts, so the intent is for the two
 * finished carts together and the money cannot differ from the two orders'
 * sum. The shipped cart's session starts it (`stripe_joint`), the pickup
 * cart's session carries it (`stripe_joined`); both keys are set here only,
 * never by the client.
 *
 * If anything fails before the card is confirmed, the lines move back and the
 * cart is whole again. Called again (a second click, or after a failed card),
 * it reuses the split and starts a new intent.
 */
export const startCardPayment = (
  cartId: string,
  ops: SharedPaymentOperations,
  config: CardStartConfig
): Promise<SharedPaymentStart> =>
  ops.withLock(cartId, () => startCardPaymentLocked(cartId, ops, config))

const startCardPaymentLocked = async (
  cartId: string,
  ops: SharedPaymentOperations,
  config: CardStartConfig
): Promise<SharedPaymentStart> => {
  const share = config.share

  if (!config.providerId) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Card payment is not configured")
  }

  const cart = await mustLoad(ops, cartId)

  if (cart.completed_at) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `Cart ${cartId} is already completed`)
  }

  // BEFORE ANY INTENT OR HOLD EXISTS (card ae3b5c4d): re-priced now, so the card is never held for an expired sale's total.
  await ops.refreshPrices(cartId)

  const linked = await linkedPickupCartId(ops, cart)
  const splitIds = new Set(await ops.splitLineIds(cartId))
  const pickupLines = cart.items.filter((line) => splitIds.has(line.id))
  const pickupCartId = await dropEmptiedPickupLink(ops, cartId, linked, pickupLines.length > 0)

  // Checked before anything changes (the fee, the lines): a refused split
  // leaves the cart as it was.
  if ((pickupLines.length || pickupCartId) && config.allowSplit === false) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This card payment does not pay a cart with pickup-only items yet"
    )
  }

  await ops.dropCashOnDeliveryFee(cartId)

  // UNDER THE CARD MINIMUM NO INTENT IS MADE (`card-minimum.ts`): asked before the lines move, so a refusal leaves the cart whole.
  const due = (await ops.cartTotal(cartId)) + (pickupCartId ? await ops.cartTotal(pickupCartId) : 0)
  // after the fee went, so a stopped customer is shown the total the card would pay; before the lines move
  try {
    refuseUnseenTotal(config.seenTotal, due)
  } catch (error) {
    await leftOverLinesBack(ops, cart, pickupCartId)
    throw error
  }
  if (isBelowCardMinimum(due)) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, CARD_MINIMUM_MESSAGE)
  }

  // NOT SPLIT: one intent for the cart itself.
  if (!pickupLines.length && !pickupCartId) {
    const total = await ops.cartTotal(cartId)
    const facts = await ops.startPayment(cartId, config.providerId, share.plain(), share.factsKey)
    return {
      ...(typeof facts.clientSecret === "string" ? { client_secret: facts.clientSecret } : {}),
      total,
      shipped_total: total,
      pickup_total: 0,
      pickup_cart_id: null,
    }
  }

  const pickupId = await moveToPickupCart(ops, cart, pickupLines, pickupCartId)

  try {
    const shipped = await ops.cartTotal(cartId)
    const pickup = await ops.cartTotal(pickupId)
    // the split itself must not change what is paid: the catch below puts the lines back
    refuseUnseenTotal(config.seenTotal, shipped + pickup)
    const facts = await ops.startPayment(
      cartId,
      config.providerId,
      share.joint(shipped + pickup),
      share.factsKey
    )
    await ops.startPayment(pickupId, config.providerId, share.joined(facts), share.factsKey)

    return {
      ...(typeof facts.clientSecret === "string" ? { client_secret: facts.clientSecret } : {}),
      total: shipped + pickup,
      shipped_total: shipped,
      pickup_total: pickup,
      pickup_cart_id: pickupId,
    }
  } catch (error) {
    await movePickupLinesBack(ops, cartId, pickupId)
    throw error
  }
}

/**
 * A SHARED CARD PAYMENT THAT DID NOT HAPPEN (P4-3c3): the card was refused, the
 * customer gave up, or the placement was refused after the card was confirmed
 * (card 2dbd6e5f). The hold is released, the lines go back to the cart the
 * customer chose them in, so the cart is whole again, and both carts' payment
 * sessions are dropped. The shipped session's drop cancels the joint intent;
 * the pickup session only joined, its drop touches nothing.
 *
 * NOT AGAINST AN ORDER BEING MADE. The Stripe webhook places the cart through
 * Medusa's completion, which does not take the split's lock but the cart's own.
 * So the order is looked for, and the hold released, under that lock: either the
 * completion ran first (its order stays, nothing is touched, its id comes back),
 * or it runs after and finds no payment session, so it makes no order.
 *
 * MEDUSA'S SESSION DELETION SWALLOWS A FAILED CANCEL and keeps the session, so
 * the release is read back; while the hold stands nothing moves.
 *
 * For a split whose payment was shared and not completed. A cart with a hold of
 * its own is released only when the caller asks (`ownCard`); anything else is
 * left as it is. Safe to run again.
 */
export const rejoinAndClearSharedSplit = (
  cartId: string,
  ops: SharedPaymentOperations,
  /**
   * A placement refused after the card was confirmed: a hold the cart has on its
   * own (one that shares nothing) is released too, if it is one of these
   * providers'. Without it only a shared payment is touched.
   */
  ownCard?: { providerIds: string[] }
): Promise<{ rejoined: boolean; order_id?: string; released?: boolean }> =>
  ops.withLock(cartId, () => rejoinSharedSplitUnderLock(cartId, ops, ownCard))

/**
 * The pickup half still carries the shared intent and the shipped cart does not
 * any more: that payment is dead. Both halves of a live one name the same intent
 * (also when the pickup part is 0 Ft, and the shipped session looks unshared).
 */
const leftBehind = (cart: SplitCart, pickup: SplitCart): boolean =>
  pickup.shared_payment &&
  !(pickup.payment_intent_id && cart.payment_intent_id === pickup.payment_intent_id)

/** `rejoinAndClearSharedSplit` for a caller that already holds the split's lock. */
export const rejoinSharedSplitUnderLock = async (
  cartId: string,
  ops: SplitOperations,
  ownCard?: { providerIds: string[] }
): Promise<{ rejoined: boolean; order_id?: string; released?: boolean }> => {
  const outcome = await ops.withCartLock(cartId, async () => {
    const cart = await mustLoad(ops, cartId)

    if (cart.completed_at || cart.order_id) {
      return { orderId: cart.order_id }
    }

    const release = async () => {
      await ops.clearPayment(cartId)
      if ((await mustLoad(ops, cartId)).payment_provider_id) {
        throw new MedusaError(
          MedusaError.Types.UNEXPECTED_STATE,
          `The card hold of cart ${cartId} could not be released, so nothing was moved`
        )
      }
    }

    const pickupCartId = await linkedPickupCartId(ops, cart)
    const pickup = pickupCartId ? await mustLoad(ops, pickupCartId) : null

    // a placed pickup order rides on the same intent: its money is left alone
    if (pickup?.completed_at) return {}

    // the pickup half alone still carries it when the buyer came back from the bank and chose another way: its lines
    // come back all the same, and the shipped cart keeps what was chosen
    if (pickupCartId && pickup && (cart.shared_payment || leftBehind(cart, pickup))) {
      if (cart.shared_payment) await release()
      return { pickupCartId }
    }

    if (!cart.payment_provider_id || !ownCard?.providerIds.includes(cart.payment_provider_id)) {
      return {}
    }
    await release()
    return { releasedOwn: true }
  })

  if (!outcome.pickupCartId) {
    return {
      rejoined: false,
      ...(outcome.orderId ? { order_id: outcome.orderId } : {}),
      ...(outcome.releasedOwn ? { released: true } : {}),
    }
  }

  // outside the cart's lock: Medusa's line workflows take it themselves
  await movePickupLinesBack(ops, cartId, outcome.pickupCartId)
  await ops.clearPayment(outcome.pickupCartId)

  return { rejoined: true }
}

/**
 * THE CUSTOMER CHOSE CARD PAYMENT FOR A MIXED CART, before any intent: the
 * cash-on-delivery fee and the earlier payment session go, so the review shows
 * the amount the card will be charged, and nothing is started yet. The intent
 * starts at placement (`startCardPayment`).
 */
export const chooseCardPayment = (cartId: string, ops: SharedPaymentOperations): Promise<{ rejoined: boolean }> =>
  ops.withLock(cartId, async () => {
    // after a shared payment left at the bank the cart is still split: the review must show all of it
    const { rejoined } = await rejoinSharedSplitUnderLock(cartId, ops)
    // under the lock Medusa's completion takes: a webhook completing the cart keeps its payment
    await ops.withCartLock(cartId, async () => {
      const cart = await mustLoad(ops, cartId)

      if (cart.completed_at) {
        throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `Cart ${cartId} is already completed`)
      }

      await ops.clearPayment(cartId)
    })
    // outside the cart's lock: Medusa's line workflows take it themselves
    await ops.dropCashOnDeliveryFee(cartId)
    return { rejoined }
  })

/**
 * WHAT A STARTED SESSION GIVES BACK (acrobot 26333). A shared session keeps its
 * facts under `factsKey`, the joint intent's secret among them. A plain
 * session has none: its data is the provider's own (for Stripe the
 * PaymentIntent, `client_secret` on top). Measured on stage 2026-10-05: a plain
 * cart's `stripe-start` answered without a secret, so the storefront could not
 * confirm the card.
 */
export const sessionStartFacts = (
  sessionData: Record<string, unknown> | null | undefined,
  factsKey: string
): Record<string, unknown> => {
  const facts = sessionData?.[factsKey]
  if (facts && typeof facts === "object") return facts as Record<string, unknown>
  const secret = sessionData?.client_secret
  return typeof secret === "string" ? { clientSecret: secret } : {}
}
