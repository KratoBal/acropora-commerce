import { orderRefundParts, type RefundOrder } from "../order-refunds"
import {
  capturedByTransfer,
  decideTransferRefund,
  TRANSFER_REFUND_METADATA_KEY,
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
const mark: TransferRefundMark = { amount: 5000, refunded_on: "2026-12-25", by: "Balázs", at: NOW.toISOString() }

describe("the record of a transfer sent back by hand", () => {
  it("records the amount that came in by transfer, the day and who", () => {
    expect(decideTransferRefund(order(), null, input(), NOW)).toEqual({ action: "record", mark })
    // only the transfer counts: the card part goes back its own way
    expect(capturedByTransfer(order({}, [paid(TRANSFER, 5000), paid(STRIPE, 2000)]))).toBe(5000)
  })

  it("a second press answers the first record", () => {
    const marked = order({ metadata: { [TRANSFER_REFUND_METADATA_KEY]: mark } })
    expect(decideTransferRefund(marked, null, input({ refunded_on: "2026-12-26", by: "Más" }), NOW)).toEqual({
      action: "already",
      mark,
    })
  })

  it("refuses an order that is not canceled, or was closed as unsuccessful", () => {
    expect(decideTransferRefund(order({ status: "pending" }), null, input(), NOW).action).toBe("not_canceled")
    expect(decideTransferRefund(order(), "closed_unsuccessfully", input(), NOW).action).toBe("not_canceled")
  })

  it("refuses when no transfer came in, a different amount, or a day that is not past", () => {
    expect(decideTransferRefund(order({}, [paid(STRIPE, 5000)]), null, input(), NOW).action).toBe("nothing_received")
    expect(decideTransferRefund(order({}, []), null, input(), NOW).action).toBe("nothing_received")
    expect(decideTransferRefund(order(), null, input({ amount: 8000 }), NOW)).toEqual({ action: "amount_differs", amount: 5000 })
    for (const refunded_on of ["2026-12-26", "2026-02-30", "tegnap"])
      expect(decideTransferRefund(order(), null, input({ refunded_on }), NOW).action).toBe("bad_day")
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
