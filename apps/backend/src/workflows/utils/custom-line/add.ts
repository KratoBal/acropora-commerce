import { MedusaError } from "@medusajs/framework/utils"

import { orderStateBlock, type OrderStateBlock, type OrderStateFacts } from "../order-state-block"
import type { OrderPaymentLock } from "../order-payment/lock"

/**
 * A LINE WITH ITS OWN NAME AND PRICE ON A PLACED ORDER (card 551c792e, phone orders, part 2). The OS asks; the line has no
 * product behind it: no variant, no SKU, no stock. One order edit on the shop's own path (`runOrderEdit`: the card hold and
 * the coupons are kept as at any edit), under the order's payment lock.
 *
 * THE SAME REQUEST SENT TWICE MAKES ONE LINE: the request id stands on the line with what was asked; a repeat gets the line
 * back, the same id with other content is refused. THE TOTAL THE COLLEAGUE SAW is compared after the edit is open, so no
 * other change can slip in between.
 */
export const CUSTOM_LINE_KIND = "custom" as const

export type CustomLineRequest = {
  request_id: string
  title: string
  quantity: number
  /** Gross, whole forints. */
  unit_price: number
  /** The order's `total` as the colleague saw it (after coupons and credit lines). */
  expected_total: number
  actor: string
}

export type CustomLineItem = {
  id: string
  quantity: number
  unit_price: number
  metadata: Record<string, unknown> | null
  vat_rate: number | null
}

export type CustomLineOrder = OrderStateFacts & {
  id: string
  total: number
  /** Gift card and loyalty credit already taken off `total`. */
  credit_line_total: number
  items: CustomLineItem[]
}

/** The order's own payment (a paid difference link is not this); null without one. */
export type CustomLinePayment = {
  online_card: boolean
  /** The authorised (or asked) amount, and what of it was taken. */
  amount: number
  captured: number
  /** A mixed cart's pickup order, whose card hold is shared with the shipped one. */
  joined: boolean
}

export type CustomLineCode =
  | "order_changed"
  | "edit_open"
  | "busy"
  | "captured"
  | "paid"
  | "mixed_cart"
  | "order_state"
  | "request_mismatch"

const MESSAGE: Record<Exclude<CustomLineCode, "busy" | "order_state">, string> = {
  order_changed: "A rendelés közben megváltozott, töltsd újra.",
  edit_open: "A rendelésen épp egy másik módosítás fut, próbáld újra.",
  captured: "A kártyás fizetés már le van vonva: a plusz tételt külön rendelésben vedd fel.",
  paid: "A rendelés már ki van fizetve: a plusz tételt külön rendelésben vedd fel.",
  mixed_cart: "Vegyes kosár átvételi rendelésénél a zárolt összegen felül nem adható hozzá tétel: vedd fel külön rendelésben.",
  request_mismatch: "Ezzel a kéréssel már más tartalmú tétel került a rendelésre, töltsd újra.",
}

const STATE_MESSAGE: Record<OrderStateBlock, string> = {
  canceled: "A rendelés törölve van, tétel nem adható hozzá.",
  fulfilled: "A rendelésből már ment csomag, tétel nem adható hozzá.",
  status: "Tételt csak kiszállítás előtt lehet hozzáadni (Feldolgozásra vár, Visszaigazolva, Készletezés alatt).",
}

export type CustomLineResult =
  | { status: "not_found" }
  | { status: "refused"; code: CustomLineCode; message: string }
  | { status: "done"; item_id: string; quantity: number; unit_price: number; order_total: number; vat_rate: number | null }

export type CustomLineOperations = {
  lock: OrderPaymentLock
  loadOrder(orderId: string): Promise<CustomLineOrder | null>
  payment(orderId: string): Promise<CustomLinePayment | null>
  hasOpenEdit(orderId: string): Promise<boolean>
  /** One order edit with the line in it; `check` runs once the edit is open, and its throw cancels the edit. */
  add(orderId: string, line: { title: string; quantity: number; unit_price: number; metadata: Record<string, unknown> }, actor: string, check: () => Promise<void>): Promise<void>
}

class Refused extends Error {
  constructor(readonly code: CustomLineCode, message: string) {
    super(message)
  }
}

const refused = (code: Exclude<CustomLineCode, "busy" | "order_state">) => new Refused(code, MESSAGE[code])

const lineOf = (order: CustomLineOrder, requestId: string): CustomLineItem | undefined =>
  order.items.find((item) => item.metadata?.request_id === requestId)

/** The answer for a line already on the order; throws if the request id stands there with other content. */
const answerFor = (order: CustomLineOrder, item: CustomLineItem, input: CustomLineRequest): CustomLineResult => {
  const asked = item.metadata?.custom_request as Partial<CustomLineRequest> | undefined
  if (asked?.title !== input.title || asked.quantity !== input.quantity || asked.unit_price !== input.unit_price) {
    throw refused("request_mismatch")
  }
  return {
    status: "done",
    item_id: item.id,
    quantity: item.quantity,
    unit_price: item.unit_price,
    order_total: order.total,
    vat_rate: item.vat_rate,
  }
}

/** Why the money already there does not let the order cost more; null if it does. */
const moneyBlock = (order: CustomLineOrder, payment: CustomLinePayment | null, more: number): Refused | null => {
  if (!(more > 0)) return null
  if (payment && payment.captured > 0) return refused(payment.online_card ? "captured" : "paid")
  // covered in full (gift card, points or a 100 percent coupon): nothing is left to collect the difference with; the shop's
  // sums are not exact, so a covered order's rest may be a hair above or below zero
  if (Math.round(order.total) <= 0) return refused("paid")
  if (payment?.online_card && payment.joined && order.total + more > payment.amount) return refused("mixed_cart")
  return null
}

const addUnderLock = async (orderId: string, input: CustomLineRequest, ops: CustomLineOperations): Promise<CustomLineResult> => {
  const order = await ops.loadOrder(orderId)
  if (!order) return { status: "not_found" }

  const existing = lineOf(order, input.request_id)
  if (existing) return answerFor(order, existing, input)

  const state = orderStateBlock(order)
  if (state) throw new Refused("order_state", STATE_MESSAGE[state])
  const money = moneyBlock(order, await ops.payment(orderId), input.quantity * input.unit_price)
  if (money) throw money
  if (await ops.hasOpenEdit(orderId)) throw refused("edit_open")

  const line = {
    title: input.title,
    quantity: input.quantity,
    unit_price: input.unit_price,
    metadata: {
      acropora_line_item_kind: CUSTOM_LINE_KIND,
      request_id: input.request_id,
      custom_request: { title: input.title, quantity: input.quantity, unit_price: input.unit_price },
    },
  }
  try {
    await ops.add(orderId, line, input.actor, async () => {
      const current = await ops.loadOrder(orderId)
      // whole forints: the shop's sums are not exact (a covered order's total is not quite zero)
      if (!current || Math.round(current.total) !== Math.round(input.expected_total)) throw refused("order_changed")
    })
  } catch (error) {
    // the OS's own item edit does not take this lock: it may have opened one between the check and ours
    if (!(error instanceof Refused) && (await ops.hasOpenEdit(orderId))) throw refused("edit_open")
    throw error
  }

  const after = (await ops.loadOrder(orderId))!
  const added = lineOf(after, input.request_id)
  if (!added) {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `The custom line of order ${orderId} is not on the order after its edit`)
  }
  return answerFor(after, added, input)
}

export const addCustomLine = async (orderId: string, input: CustomLineRequest, ops: CustomLineOperations): Promise<CustomLineResult> => {
  try {
    return await ops.lock(orderId, () => addUnderLock(orderId, input, ops))
  } catch (error) {
    if (error instanceof Refused) return { status: "refused", code: error.code, message: error.message }
    if (MedusaError.isMedusaError(error)) {
      const { type, message } = error as MedusaError
      // the lock's own answer after a minute's wait
      if (type === MedusaError.Types.CONFLICT) return { status: "refused", code: "busy", message }
      // the card hold's rules refused the edit: their message names the reason
      if (type === MedusaError.Types.NOT_ALLOWED) return { status: "refused", code: "order_state", message }
    }
    throw error
  }
}
