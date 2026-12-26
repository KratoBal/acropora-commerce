import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { ORDER_BUSINESS_STATUS_MODULE } from "../../../modules/order-business-status"
import { GIVEN_BACK_METADATA_KEY } from "../cancel-on-unsuccessful-close"
import { CANCEL_REFUND_NOTE, CANCEL_REFUNDS_NOTED_KEY } from "../order-cancel-guard"
import { orderRefundParts, type RefundOrder } from "../order-refunds"
import {
  owedByTransfer,
  decideTransferRefund,
  readTransferRefund,
  recordTransferRefund,
  TRANSFER_REFUND_METADATA_KEY,
  transferRefundStateOf,
  type TransferRefundMark,
} from "../transfer-refund-mark"

const TRANSFER = "pp_acropora_transfer"
const STRIPE = "pp_stripe_stripe"
const NOW = new Date("2026-12-25T11:00:00.000Z")

const paid = (provider_id: string, captured: number, refunded = 0) => ({
  provider_id,
  amount: captured,
  captures: captured ? [{ amount: captured }] : [],
  refunds: refunded ? [{ amount: refunded }] : [],
  canceled_at: null,
  created_at: "2026-12-01T10:00:00.000Z",
})

/** A canceled order paid by gift card (3000) and bank transfer (5000): the cancellation booked a refund record by itself. */
const order = (over: Partial<RefundOrder> = {}, payments: unknown[] = [paid(TRANSFER, 5000, 5000)]): RefundOrder => ({
  id: "o_1",
  status: "canceled",
  metadata: null,
  credit_lines: [{ id: "cl_1", amount: 3000, reference: "gift_card", reference_id: "gc_1", metadata: { cart_id: "cart_1" } }],
  payment_collections: [{ payments: payments as never }],
  ...over,
})
const ledger = [
  { gift_card_id: "gc_1", kind: "redeem", amount: -3000, reference: "cart_1" },
  { gift_card_id: "gc_1", kind: "refund", amount: 3000, reference: "cart_1" },
]
const input = (over = {}) => ({ amount: 5000, refunded_on: "2026-12-25", by: "Balázs", ...over })
const mark: TransferRefundMark = {
  amount: 5000,
  refunded_on: "2026-12-25",
  by: "Balázs",
  by_user_id: "user_1",
  at: NOW.toISOString(),
}

describe("the record of a transfer sent back by hand", () => {
  it("records the amount that came in by transfer, the day and who", () => {
    expect(decideTransferRefund(order(), null, input(), "user_1", NOW)).toEqual({ action: "record", mark })
    // only the transfer counts: the card part goes back its own way
    expect(owedByTransfer(order({}, [paid(TRANSFER, 5000), paid(STRIPE, 2000)]))).toBe(5000)
  })

  it("a second press answers the first record", () => {
    const marked = order({ metadata: { [TRANSFER_REFUND_METADATA_KEY]: mark } })
    expect(decideTransferRefund(marked, null, input({ refunded_on: "2026-12-26", by: "Más" }), "user_2", NOW)).toEqual({
      action: "already",
      mark,
    })
  })

  // the unsuccessful close of an unshipped order cancels it, so such an order is canceled like any other
  it("refuses an order that is not canceled", () => {
    expect(decideTransferRefund(order({ status: "pending" }), null, input(), "user_1", NOW).action).toBe("not_called_off")
    expect(decideTransferRefund(order({ status: "completed" }), null, input(), "user_1", NOW).action).toBe("not_called_off")
  })

  it("refuses when no transfer came in, a different amount, or a day that is not past", () => {
    expect(decideTransferRefund(order({}, [paid(STRIPE, 5000)]), null, input(), "user_1", NOW).action).toBe("nothing_received")
    expect(decideTransferRefund(order({}, []), null, input(), "user_1", NOW).action).toBe("nothing_received")
    expect(decideTransferRefund(order(), null, input({ amount: 8000 }), "user_1", NOW)).toEqual({ action: "amount_differs", amount: 5000 })
    for (const refunded_on of ["2026-12-26", "2026-02-30", "tegnap"])
      expect(decideTransferRefund(order(), null, input({ refunded_on }), "user_1", NOW).action).toBe("bad_day")
  })
})

describe("a part of the transfer that went back before the cancellation (card 422d87e9)", () => {
  const booked = { amount: 3500, note: CANCEL_REFUND_NOTE }
  const refunds = (...rows: unknown[]) => order({}, [{ ...paid(TRANSFER, 5000), refunds: rows }])

  it("what is recorded and shown is the rest; the page has the early part as sent back, the rest by the record", () => {
    const early = refunds({ amount: 1500, note: null }, booked)
    expect(transferRefundStateOf(early, null)).toEqual({ recordable: true, amount: 3500, record: null })
    expect(decideTransferRefund(early, null, input(), "user_1", NOW)).toEqual({ action: "amount_differs", amount: 3500 })
    const recorded = decideTransferRefund(early, null, input({ amount: 3500 }), "user_1", NOW)
    expect(recorded).toEqual({ action: "record", mark: { ...mark, amount: 3500 } })
    const parts = (metadata: Record<string, unknown>) =>
      orderRefundParts({ ...early, credit_lines: [], metadata }, null, [])
    expect(parts({})).toEqual([
      { kind: "transfer", amount: 1500, done: true },
      { kind: "transfer", amount: 3500, done: false },
    ])
    expect(parts({ [TRANSFER_REFUND_METADATA_KEY]: { ...mark, amount: 3500 } })).toEqual([{ kind: "transfer", amount: 5000, done: true }])
  })

  it("all of it sent back before the cancellation: nothing is offered to be sent again, by the cancellation's mark", () => {
    const whole = refunds({ amount: 5000, note: null })
    const marked = { ...whole, metadata: { [CANCEL_REFUNDS_NOTED_KEY]: true } }
    expect(transferRefundStateOf(marked, null)).toEqual({ recordable: false, amount: 0, record: null })
    expect(decideTransferRefund(marked, null, input(), "user_1", NOW)).toEqual({ action: "nothing_received" })
    expect(owedByTransfer(whole)).toBe(5000)
  })

  it("the cancellation's booking alone is nobody's transfer; without its note (an older order) nothing is claimed", () => {
    expect(owedByTransfer(refunds({ amount: 5000, note: CANCEL_REFUND_NOTE }))).toBe(5000)
    expect(owedByTransfer(refunds({ amount: 1500, note: null }, { amount: 3500, note: null }))).toBe(5000)
  })
})

describe("what the OS reads before the press", () => {
  it("says the transfer amount and that it can be recorded, then answers the record", () => {
    expect(transferRefundStateOf(order(), null)).toEqual({ recordable: true, amount: 5000, record: null })
    expect(transferRefundStateOf(order({ metadata: { [TRANSFER_REFUND_METADATA_KEY]: mark } }), null)).toEqual({
      recordable: false,
      amount: 5000,
      record: mark,
    })
  })

  it("cannot be recorded on an open order, or when nothing came in", () => {
    expect(transferRefundStateOf(order({ status: "pending" }), null).recordable).toBe(false)
    expect(transferRefundStateOf(order({}, [paid(STRIPE, 5000)]), null)).toEqual({ recordable: false, amount: 0, record: null })
  })
})

describe("the parts of a mixed payment after the record", () => {
  it("only the transfer part turns done, the others keep their own answer", () => {
    const payments = [paid(TRANSFER, 5000, 5000), paid("pp_system_default", 1000)]
    const before = orderRefundParts(order({}, payments), null, ledger)
    expect(before).toEqual([
      { kind: "gift_card", amount: 3000, done: true },
      { kind: "transfer", amount: 5000, done: false },
      { kind: "other", amount: 1000, done: false },
    ])
    const after = orderRefundParts(order({ metadata: { [TRANSFER_REFUND_METADATA_KEY]: mark } }, payments), null, ledger)
    expect(after).toEqual([
      { kind: "gift_card", amount: 3000, done: true },
      { kind: "transfer", amount: 5000, done: true },
      { kind: "other", amount: 1000, done: false },
    ])
  })
})

/** A container holding one order: the graph reads it, the order module merges what it is given, the lock runs the job. */
const shop = (stored: RefundOrder, business: string | null = null) => {
  const writes: { id: string; metadata: Record<string, unknown> }[][] = []
  const state = { ...stored, metadata: { keep: "me", ...stored.metadata } as Record<string, unknown> }
  const registry: Record<string, unknown> = {
    [ORDER_BUSINESS_STATUS_MODULE]: {
      listOrderBusinessStatusModels: async () => (business ? [{ status: business }] : []),
    },
    [ContainerRegistrationKeys.QUERY]: { graph: async () => ({ data: [state] }) },
    [Modules.LOCKING]: { execute: async (_key: string, job: () => Promise<unknown>) => job() },
    [Modules.ORDER]: {
      updateOrders: async (rows: { id: string; metadata: Record<string, unknown> }[]) => {
        writes.push(rows)
        Object.assign(state.metadata, rows[0].metadata)
      },
    },
  }
  return { container: { resolve: (key: string) => registry[key] } as never, writes, state }
}

describe("the write on a canceled order", () => {
  it("writes the mark through the order module, only its own key, and a second press writes nothing", async () => {
    const { container, writes, state } = shop(order())
    const first = await recordTransferRefund(container, "o_1", input(), "user_1", NOW)
    expect(first).toEqual({ status: "recorded", mark })
    expect(writes).toEqual([[{ id: "o_1", metadata: { [TRANSFER_REFUND_METADATA_KEY]: mark } }]])
    expect(state.metadata.keep).toBe("me")

    const second = await recordTransferRefund(container, "o_1", input({ by: "Más" }), "user_2", NOW)
    expect(second).toEqual({ status: "already", mark })
    expect(writes).toHaveLength(1)
    expect(await readTransferRefund(container, "o_1")).toEqual({ recordable: false, amount: 5000, record: mark })
  })

  it("writes nothing on an order that is not canceled", async () => {
    const { container, writes } = shop(order({ status: "pending" }))
    expect(await recordTransferRefund(container, "o_1", input(), "user_1", NOW)).toEqual({ status: "not_called_off" })
    expect(writes).toEqual([])
  })
})

// card 33b57a00: a parcel that came back cannot be canceled in Medusa, yet the prepaid money is owed
describe("an order closed as unsuccessful that was never canceled", () => {
  const FAILED = "closed_unsuccessfully"
  const failed = (over: Partial<RefundOrder> = {}, payments: unknown[] = [paid(TRANSFER, 5000)]) =>
    order({ status: "pending", credit_lines: [], ...over }, payments)

  it("owes the transfer and takes the record, whether Medusa calls it pending or completed", () => {
    for (const status of ["pending", "completed"]) {
      expect(transferRefundStateOf(failed({ status }), FAILED)).toEqual({ recordable: true, amount: 5000, record: null })
      expect(decideTransferRefund(failed({ status }), FAILED, input(), "user_1", NOW)).toEqual({ action: "record", mark })
    }
    // any other business status is an order still on its way
    for (const business of ["out_for_delivery", "closed", null])
      expect(decideTransferRefund(failed(), business, input(), "user_1", NOW).action).toBe("not_called_off")
  })

  it("takes off what a person refunded in the shop, not the booking of a cancellation that did not happen", () => {
    const after = (...refunds: unknown[]) => failed({}, [{ ...paid(TRANSFER, 5000), refunds }])
    expect(transferRefundStateOf(after({ amount: 1500, note: null }), FAILED).amount).toBe(3500)
    expect(transferRefundStateOf(after({ amount: 5000, note: null }), FAILED)).toEqual({ recordable: false, amount: 0, record: null })
    expect(decideTransferRefund(after({ amount: 5000, note: null }), FAILED, input(), "user_1", NOW).action).toBe("nothing_received")
    expect(transferRefundStateOf(after({ amount: 5000, note: CANCEL_REFUND_NOTE }), FAILED).amount).toBe(5000)
  })

  it("asks for nothing once the hand refund of the close was settled", () => {
    const settled = failed({
      metadata: { [GIVEN_BACK_METADATA_KEY]: { captured_unrefunded: 5000, settled_at: "2026-12-25T10:00:00Z", settled_by: "x" } },
    })
    expect(transferRefundStateOf(settled, FAILED)).toEqual({ recordable: false, amount: 0, record: null })
    expect(decideTransferRefund(settled, FAILED, input(), "user_1", NOW)).toEqual({ action: "settled_by_hand" })
  })

  it("the record turns the page's transfer part done", () => {
    const parts = (metadata: Record<string, unknown> | null) => orderRefundParts(failed({ metadata }), FAILED, [])
    expect(parts(null)).toEqual([{ kind: "transfer", amount: 5000, done: false }])
    expect(parts({ [TRANSFER_REFUND_METADATA_KEY]: mark })).toEqual([{ kind: "transfer", amount: 5000, done: true }])
    // a booking left by a cancellation that failed moved nothing
    const booked = failed({}, [{ ...paid(TRANSFER, 5000), refunds: [{ amount: 5000, note: CANCEL_REFUND_NOTE }] }])
    expect(orderRefundParts(booked, FAILED, [])).toEqual([{ kind: "transfer", amount: 5000, done: false }])
  })

  it("writes the mark, reading the business status from the shop's own table", async () => {
    const { container, writes } = shop(failed(), FAILED)
    expect(await readTransferRefund(container, "o_1")).toEqual({ recordable: true, amount: 5000, record: null })
    expect(await recordTransferRefund(container, "o_1", input(), "user_1", NOW)).toEqual({ status: "recorded", mark })
    expect(writes).toHaveLength(1)
  })
})
