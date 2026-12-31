import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { GIFT_CARD_MODULE } from "../../../modules/gift-card"
import { LOYALTY_MODULE } from "../../../modules/loyalty"
import { GIVEN_BACK_METADATA_KEY } from "../cancel-on-unsuccessful-close"
import { calledOffMoneyParts, orderRefundParts, orderRefundsOf, type GiftCardLedgerRow, type RefundOrder } from "../order-refunds"

/*
  WHAT TURNS THIS RED (card e909a98d). A part of a called-off order that is missing or without its amount; a state read from the
  cancellation instead of the ledger or the refund record; a transfer called done because the cancellation booked a refund, or
  still pending although a person recorded the refund on an order that could not be cancelled; an
  order that is not called off, or one paid by bank card only, that grows the field; an order lost with an unreadable ledger.
*/
const gift = (amount: number, id = "cl_1") => ({
  id,
  reference: "gift_card",
  reference_id: "gc_1",
  amount,
  metadata: { cart_id: "cart_1" },
})
const redeem = (amount: number): GiftCardLedgerRow => ({ gift_card_id: "gc_1", kind: "redeem", amount: -amount, reference: "cart_1" })
const refund = (amount: number): GiftCardLedgerRow => ({ gift_card_id: "gc_1", kind: "refund", amount, reference: "cart_1" })
const paid = (provider_id: string, captured: number, refunded = 0, over: Record<string, unknown> = {}) => ({
  provider_id,
  amount: captured,
  captures: captured ? [{ amount: captured }] : [],
  refunds: refunded ? [{ amount: refunded }] : [],
  canceled_at: null,
  created_at: "2026-12-01T10:00:00.000Z",
  ...over,
})
const STRIPE = "pp_stripe_stripe"
const TRANSFER = "pp_acropora_transfer"
const order = (over: Partial<RefundOrder> = {}, payments: unknown[] = []): RefundOrder => ({
  id: "o_1",
  status: "canceled",
  metadata: null,
  credit_lines: [gift(3000)],
  payment_collections: [{ payments: payments as never }],
  ...over,
})

describe("the parts of a called-off order", () => {
  it("gift card and bank card, both back: two parts, each with its amount", () => {
    expect(orderRefundParts(order({}, [paid(STRIPE, 5000, 5000)]), null, [redeem(3000), refund(3000)])).toEqual([
      { kind: "gift_card", amount: 3000, done: true },
      { kind: "card", amount: 5000, done: true },
    ])
  })

  it("the cancellation alone proves nothing: without a ledger row and a refund record both are pending", () => {
    expect(orderRefundParts(order({}, [paid(STRIPE, 5000)]), null, [redeem(3000)])).toEqual([
      { kind: "gift_card", amount: 3000, done: false },
      { kind: "card", amount: 5000, done: false },
    ])
  })

  it("a refund record on a transfer is the cancellation's own booking: it stays pending, also with no gift card", () => {
    const parts = [{ kind: "transfer", amount: 5000, done: false }]
    expect(orderRefundParts(order({ credit_lines: [] }, [paid(TRANSFER, 5000, 5000)]), null, [])).toEqual(parts)
    expect(orderRefundParts(order({}, [paid(TRANSFER, 5000, 5000)]), null, [redeem(3000), refund(3000)])).toEqual([
      { kind: "gift_card", amount: 3000, done: true },
      ...parts,
    ])
  })

  it("a person's mark settles the money of an order that could not be cancelled", () => {
    const closed = (mark: Record<string, unknown>) =>
      orderRefundParts(
        order({ status: "completed", metadata: { [GIVEN_BACK_METADATA_KEY]: mark } }, [paid(TRANSFER, 5000)]),
        "closed_unsuccessfully",
        [redeem(3000), refund(3000)]
      )
    expect(closed({ credit_lines: 1, captured_unrefunded: 5000 })?.[1]).toEqual({ kind: "transfer", amount: 5000, done: false })
    expect(closed({ captured_unrefunded: 5000, settled_at: "2026-12-02T10:00:00.000Z" })?.[1]).toEqual({
      kind: "transfer",
      amount: 5000,
      done: true,
    })
  })

  // card 909d3764. RED when: money a person sent back is shown as still to come after the mark was opened again, or the open rest as done
  it("a hand settlement counts by its amount, after the mark was opened again too", () => {
    const mark = { captured_unrefunded: 1000, settled_before: [{ amount: 4000, settled_at: "2026-12-02T10:00:00.000Z" }] }
    expect(
      orderRefundParts(order({ status: "completed", metadata: { [GIVEN_BACK_METADATA_KEY]: mark }, credit_lines: [] }, [paid(STRIPE, 5000)]), "closed_unsuccessfully", [])
    ).toEqual([
      { kind: "card", amount: 4000, done: true },
      { kind: "card", amount: 1000, done: false },
    ])
  })

  it.each(["completed", "pending"])("a refund recorded on an order that could not be cancelled (%s) is a person's: it counts, without a mark", (status) => {
    const closed = (provider: string, refunded: number) =>
      orderRefundParts(order({ status, credit_lines: [] }, [paid(provider, 5000, refunded)]), "closed_unsuccessfully", [])
    expect(closed(TRANSFER, 5000)).toEqual([{ kind: "transfer", amount: 5000, done: true }])
    expect(closed(TRANSFER, 2000)).toEqual([
      { kind: "transfer", amount: 2000, done: true },
      { kind: "transfer", amount: 3000, done: false },
    ])
    expect(closed(TRANSFER, 0)).toEqual([{ kind: "transfer", amount: 5000, done: false }])
    expect(closed("pp_acropora_cod", 5000)).toEqual([{ kind: "other", amount: 5000, done: true }])
  })

  // red: the page asks for (and the OS offers) a second transfer of money that had gone back before the cancellation
  it("a transfer that went back whole before the cancellation is done, by the cancellation's mark", () => {
    const sent = paid(TRANSFER, 5000, 5000)
    const parts = (metadata: Record<string, unknown> | null) => orderRefundParts(order({ metadata, credit_lines: [] }, [sent]), null, [])
    expect(parts({ acropora_cancel_refunds_noted: true })).toEqual([{ kind: "transfer", amount: 5000, done: true }])
    expect(parts(null)).toEqual([{ kind: "transfer", amount: 5000, done: false }])
  })

  it("a bank card alone given back by hand: the page says it, since the payment status still reads captured", () => {
    const closed = (metadata: Record<string, unknown>) =>
      orderRefundParts(order({ status: "completed", metadata, credit_lines: [] }, [paid(STRIPE, 5000)]), "closed_unsuccessfully", [])
    expect(closed({ [GIVEN_BACK_METADATA_KEY]: { captured_unrefunded: 5000, settled_at: "2026-12-25" } })).toEqual([{ kind: "card", amount: 5000, done: true }])
    expect(closed({})).toBeUndefined()
  })

  it("a half refund is two parts, the done one first", () => {
    expect(orderRefundParts(order({}, [paid(STRIPE, 5000, 2000)]), null, [redeem(3000), refund(3000)])?.slice(1)).toEqual([
      { kind: "card", amount: 2000, done: true },
      { kind: "card", amount: 3000, done: false },
    ])
  })

  it("a card hold that was never captured: released only when its payment is cancelled; the last hold counts", () => {
    const holds = (canceled_at: string | null) => [
      paid(STRIPE, 0, 0, { amount: 6000, canceled_at, created_at: "2026-12-03T10:00:00.000Z" }),
      paid(STRIPE, 0, 0, { amount: 5000, canceled_at: "2026-12-02T10:00:00.000Z" }),
    ]
    expect(orderRefundParts(order({}, holds("2026-12-04T10:00:00.000Z")), null, [redeem(3000), refund(3000)])?.[1]).toEqual({
      kind: "card_hold",
      amount: 6000,
      done: true,
    })
    expect(orderRefundParts(order({}, holds(null)), null, [redeem(3000)])?.[1]).toEqual({
      kind: "card_hold",
      amount: 6000,
      done: false,
    })
    // the link's payment was captured: the released hold beside it is no part
    expect(orderRefundParts(order({}, [...holds(null), paid(STRIPE, 7000, 7000)]), null, [redeem(3000)])).toHaveLength(2)
  })

  // card c550937d: the bank shows the hold of both parts, the shipped order's payment carries only its own
  it("the shared hold of a mixed cart is told whole while it carries the other part", () => {
    const data = { stripe_share: { transactionId: "pi_1", own: 4700, total: 15700 } }
    const held = (canceled_at: string | null, metadata: Record<string, unknown> | null) =>
      calledOffMoneyParts(
        order({ metadata, credit_lines: [] }, [paid(STRIPE, 0, 0, { amount: 4700, canceled_at, data })]),
        null,
        []
      )
    const made = { acropora_pickup_order_id: "o_2" }
    expect(held("2026-12-26T00:00:00Z", null)).toEqual([{ kind: "card_hold", amount: 15700, done: true }])
    expect(held("2026-12-26T00:00:00Z", made)).toEqual([{ kind: "card_hold", amount: 15700, done: true }])
    expect(held(null, null)).toEqual([{ kind: "card_hold", amount: 15700, done: false }])
    // closed without a cancel while the pickup order lives: what becomes of its part is not this order's to say
    expect(held(null, made)).toEqual([{ kind: "card_hold", amount: 4700, done: false }])
  })

  it("a surplus that went back before the cancellation: the net amount, pending until the rest is back too", () => {
    const edited = order({ credit_lines: [gift(5000), gift(-1000, "cl_2")] })
    expect(orderRefundParts(edited, null, [redeem(5000), refund(1000)])).toEqual([{ kind: "gift_card", amount: 4000, done: false }])
    expect(orderRefundParts(edited, null, [redeem(5000), refund(1000), refund(4000)])).toEqual([
      { kind: "gift_card", amount: 4000, done: true },
    ])
  })

  it("no redemption in the ledger, another cart's refund: pending", () => {
    expect(orderRefundParts(order(), null, [])).toEqual([{ kind: "gift_card", amount: 3000, done: false }])
    expect(orderRefundParts(order(), null, [redeem(3000), { ...refund(3000), reference: "cart_2" }])?.[0]!.done).toBe(false)
  })

  it("nothing for a live order, for a bank card alone, and for an order nothing was paid on", () => {
    const both = [paid(STRIPE, 5000, 5000)]
    expect(orderRefundParts(order({ status: "pending" }, both), "confirmed", [redeem(3000)])).toBeUndefined()
    expect(orderRefundParts(order({ credit_lines: [] }, both), null, [])).toBeUndefined()
    expect(orderRefundParts(order({ credit_lines: [] }), null, [])).toBeUndefined()
  })
})

describe("every part, for the closing mail (card 3d48e648)", () => {
  const all = (o: RefundOrder, business: string | null = "closed_unsuccessfully") => calledOffMoneyParts(o, business, [])
  const card = (over: Partial<RefundOrder>, payments: unknown[]) => order({ credit_lines: [], ...over }, payments)

  it("an order paid by bank card only is told too: refunded, still to be refunded, or a hold; the pages leave taken money to the status", () => {
    const cases: [RefundOrder, unknown][] = [
      [card({}, [paid(STRIPE, 5000, 5000)]), [{ kind: "card", amount: 5000, done: true }]],
      [card({ status: "pending" }, [paid(STRIPE, 5000)]), [{ kind: "card", amount: 5000, done: false }]],
      [card({}, [paid(STRIPE, 0, 0, { amount: 5000, canceled_at: "2026-12-02" })]), [{ kind: "card_hold", amount: 5000, done: true }]],
    ]
    for (const [o, parts] of cases) expect(all(o)).toEqual(parts)
    for (const [o] of cases.slice(0, 2)) expect(orderRefundParts(o, "closed_unsuccessfully", [])).toBeUndefined()
    // card acf45cd3: a released hold IS said on the pages, the status word ("payment canceled") does not say the money is free
    expect(orderRefundParts(cases[2]![0], "closed_unsuccessfully", [])).toEqual(cases[2]![1])
  })

  // red: the pages saying "Feloldottuk a zárolást" beside the points, while the shipped order still holds the money
  it("a pickup half paid by points and the shared hold: the points are told, the hold is not", () => {
    const credit = { id: "cl_p", reference: "loyalty_points", reference_id: "c_1", amount: 500, metadata: { cart_id: "cart_1", points: 500 } }
    const half = (metadata: Record<string, unknown>) =>
      orderRefundParts(order({ metadata, credit_lines: [credit] }, [paid(STRIPE, 0, 0, { amount: 5000, canceled_at: "2026-12-25" })]), null, [])
    expect(half({ acropora_parent_order_id: "o_0" })?.map((part) => part.kind)).toEqual(["points"])
    expect(half({})?.map((part) => part.kind)).toEqual(["card_hold", "points"])
  })

  it("cash on delivery that was never taken over: called off, and no part at all; an order not called off has no answer", () => {
    expect(all(card({}, [paid("pp_acropora_cod", 0)]))).toEqual([])
    expect(all(card({ status: "pending" }, [paid(STRIPE, 5000)]), "confirmed")).toBeUndefined()
  })
})

describe("the ledger's read", () => {
  const run = async (list: jest.Mock, orders: Parameters<typeof orderRefundsOf>[1]) => {
    const warn = jest.fn()
    const container = {
      resolve: (key: string) => {
        if (key === GIFT_CARD_MODULE) return { listGiftCardTransactions: list }
        if (key === ContainerRegistrationKeys.LOGGER) return { warn }
        throw new Error(`unexpected ${key}`)
      },
    } as never
    return { parts: await orderRefundsOf(container, orders), warn }
  }

  it("asks for the called-off orders' cards and carts only, with no row limit", async () => {
    const list = jest.fn().mockResolvedValue([redeem(3000), refund(3000)])
    const live = order({ id: "o_2", status: "pending", credit_lines: [{ ...gift(100), reference_id: "gc_2" }] })
    const { parts } = await run(list, [
      { order: order(), business: null },
      { order: live, business: "confirmed" },
    ])
    expect(list).toHaveBeenCalledTimes(1)
    expect(list.mock.calls[0]![0]).toEqual({ gift_card_id: ["gc_1"], reference: ["cart_1"], kind: ["redeem", "refund"] })
    expect(list.mock.calls[0]![1]).toMatchObject({ take: null })
    expect([...parts]).toEqual([["o_1", [{ kind: "gift_card", amount: 3000, done: true }]]])
  })

  // card b5677bad: the points that went back when the order got cheaper are not told again at its call-off, and none left is no part
  it("tells only the points that were still out, whatever a point was worth, once a version", () => {
    const line = (id: string, amount: number, metadata: Record<string, unknown>) => ({ id, reference: "loyalty_points", reference_id: "c_1", amount, metadata })
    const parts = (...back: ReturnType<typeof line>[]) =>
      orderRefundParts(
        { id: "o_1", status: "canceled", credit_lines: [line("a", 5000, { cart_id: "cart_1", points: 1000 }), ...back] },
        null,
        [],
        new Set(["reverse:cart_1"])
      )
    expect(parts(line("b", -2000, { created_in_version: 2 }), line("c", -500, { created_in_version: 3 }))).toEqual([{ kind: "points", amount: 500, done: true }])
    expect(parts(line("b", -2000, { created_in_version: 2 }), line("b2", -2000, { created_in_version: 2 }))).toEqual([{ kind: "points", amount: 600, done: true }])
    expect(parts(line("b", -5000, { created_in_version: 2 }))).toBeUndefined()
  })

  it("the points are told by their own ledger, once a cart; unreadable, only they are missing", async () => {
    const line = (id: string, cart: string, points: number) => ({
      id,
      reference: "loyalty_points",
      reference_id: "cus_1",
      amount: points,
      metadata: { cart_id: cart, points },
    })
    const paidByPoints = order({ credit_lines: [line("a", "cart_1", 500), line("b", "cart_1", 500), line("c", "cart_2", 200)] }, [paid(STRIPE, 5000, 5000)])
    const read = async (entries: jest.Mock, partsOf?: typeof orderRefundParts, paidOrder = paidByPoints) => {
      const container = {
        resolve: (key: string) => (key === LOYALTY_MODULE ? { listLoyaltyEntries: entries } : { warn: jest.fn() }),
      } as never
      return (await orderRefundsOf(container, [{ order: paidOrder, business: null }], partsOf)).get("o_1")
    }
    const entries = jest.fn().mockResolvedValue([{ id: "l", reference: "reverse:cart_1" }])
    expect(await read(entries)).toEqual([
      { kind: "card", amount: 5000, done: true },
      { kind: "points", amount: 500, done: true },
      { kind: "points", amount: 200, done: false },
    ])
    expect(entries.mock.calls[0]).toEqual([
      { reference: ["reverse:cart_1", "reverse:cart_2"] },
      { select: ["id", "reference"], take: null },
    ])
    const down = jest.fn().mockRejectedValue(new Error("down"))
    // a bank card beside them: the payment status says it
    expect(await read(down)).toBeUndefined()
    // red: a transfer still here goes unsaid, under a payment status that reads "refunded" from the cancellation's booking
    expect(await read(down, undefined, { ...paidByPoints, payment_collections: order({}, [paid(TRANSFER, 5000, 5000)]).payment_collections })).toEqual([
      { kind: "transfer", amount: 5000, done: false },
    ])
    // the mail tells the money, whatever the points' ledger does
    expect(await read(down, calledOffMoneyParts)).toEqual([{ kind: "card", amount: 5000, done: true }])
  })

  it("no gift card, no read", async () => {
    const list = jest.fn()
    const { parts } = await run(list, [{ order: order({ credit_lines: [] }, [paid(TRANSFER, 5000, 5000)]), business: null }])
    expect(list).not.toHaveBeenCalled()
    expect(parts.get("o_1")).toHaveLength(1)
  })

  it("an unreadable ledger leaves out the gift card orders only, and says so in the log", async () => {
    const list = jest.fn().mockRejectedValue(new TypeError("secret"))
    const { parts, warn } = await run(list, [
      { order: order(), business: null },
      { order: order({ id: "o_3", credit_lines: [] }, [paid(TRANSFER, 5000)]), business: null },
    ])
    expect([...parts.keys()]).toEqual(["o_3"])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]![0]).not.toContain("secret")
  })
})
