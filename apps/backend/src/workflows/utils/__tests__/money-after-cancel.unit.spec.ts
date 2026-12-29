import type { CancelOrderFacts, CancelPayment } from "../order-cancel-guard"
import { settleMoneyAfterCancel, type CancelMoment, type MoneyAfterCancelOperations } from "../money-after-cancel"

/*
  WHAT TURNS THIS RED (card ebd2383d; measured 2026-12-29: 11 of 284 orders ended canceled with the money kept, and nothing said so):
  captured money left after the cancel that is not asked back once more; what still stays not written on the order with its amount; a hold
  Medusa failed to release passing as released, though the card may have been charged; an order that could not be read passing as settled; money sent to the card of
  an order canceled before, which a person may have paid back already; a person asked to pay back what Stripe has sent back.
*/
const card = (over: Partial<CancelPayment> = {}): CancelPayment => ({
  id: "pay_1",
  outstanding: 0,
  captured: 0,
  canceled: false,
  data: { id: "pi_1" },
  provider_id: "pp_stripe_stripe",
  ...over,
})
const run = async (payments: CancelPayment[] | "gone" | "unreadable", opts: { refund?: string; release?: string; mark?: string; charged?: number; back?: boolean; moment?: CancelMoment } = {}) => {
  const calls: string[] = []
  const errors: string[] = []
  const step = (name: string, fails?: string) => async (id: string, amount?: number) => {
    calls.push([name, id, amount].filter((part) => part !== undefined).join(" "))
    if (fails) throw new Error(fails)
  }
  const facts: CancelOrderFacts = {
    id: "order_1",
    status: "canceled",
    openFulfillments: 0,
    pickupPaymentLive: false,
    payments: Array.isArray(payments) ? payments : [],
  }
  const ops: MoneyAfterCancelOperations = {
    load: async () => {
      if (payments === "unreadable") throw new Error("database down")
      return payments === "gone" ? null : facts
    },
    refund: step("refund", opts.refund),
    releaseHold: step("release", opts.release),
    chargedAtStripe: async () => {
      if (opts.charged === undefined) throw new Error("stripe could not be reached")
      return opts.charged
    },
    bookCharge: step("book"),
    backAtStripe: async () => {
      if (opts.back === undefined) throw new Error("stripe could not be reached")
      return opts.back
    },
    markMoneyLeft: step("mark", opts.mark),
    logError: (message) => void errors.push(message),
  }
  const answer = await settleMoneyAfterCancel("order_1", ops, opts.moment ?? "just_canceled").catch((error: Error) => error.message)
  return { answer, calls, errors }
}

describe("settleMoneyAfterCancel", () => {
  it("nothing left (released, or captured and refunded): touches nothing", async () => {
    const done = [card({ canceled: true }), card({ id: "pay_2", captured: 5000 })]
    expect(await run(done)).toEqual({ answer: { left: 0 }, calls: [], errors: [] })
    expect(await run("gone")).toEqual({ answer: { left: 0 }, calls: [], errors: [] })
  })

  it("captured money left: refunded now, no mark", async () => {
    expect(await run([card({ captured: 33490, outstanding: 33490 })])).toEqual({ answer: { left: 0 }, calls: ["refund pay_1 33490"], errors: [] })
  })

  it("a refund that fails: the amount is written on the order and logged with the payment's Stripe id", async () => {
    const { answer, calls, errors } = await run([card({ captured: 33490, outstanding: 33490 })], { refund: "Stripe refused" })
    expect(answer).toEqual({ left: 33490 })
    expect(calls).toEqual(["refund pay_1 33490", "mark order_1 33490"])
    expect(errors).toEqual([expect.stringMatching(/33490 on payment pi_1 was NOT refunded: Stripe refused/)])
  })

  // card ebd2383d, found before the review: a person sent it back by bank transfer, then closed the order; the card would be paid again
  it("an order canceled before: nothing is refunded, what the shop shows as kept is written down", async () => {
    const { answer, calls } = await run([card({ captured: 33490, outstanding: 33490 })], { moment: "canceled_before", back: false })
    expect(calls).toEqual(["mark order_1 33490"])
    expect(answer).toEqual({ left: 33490 })
  })

  it("a charge found on an order canceled before is booked and written down, not refunded", async () => {
    const { calls } = await run([card()], { moment: "canceled_before", release: "status of succeeded", charged: 33490, back: false })
    expect(calls).toEqual(["release pay_1", "book pay_1 33490", "mark order_1 33490"])
  })

  it("a refund whose answer was lost: Stripe has the whole charge back, so nobody is asked to pay by hand", async () => {
    const paid = [card({ captured: 33490, outstanding: 33490 })]
    const { answer, calls, errors } = await run(paid, { refund: "has already been refunded", back: true })
    expect([answer, calls]).toEqual([{ left: 0 }, ["refund pay_1 33490"]])
    expect(errors).toEqual([expect.stringMatching(/refunded only at Stripe/)])
    // only a card's money is at Stripe
    const transfer = [card({ captured: 33490, outstanding: 33490, provider_id: "pp_acropora_transfer" })]
    expect((await run(transfer, { refund: "no", back: true })).answer).toEqual({ left: 33490 })
  })

  it("two payments, one refund fails: only that one's amount is left", async () => {
    const refund = jest.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("no"))
    const marks: number[] = []
    const payments = [card({ captured: 100, outstanding: 100 }), card({ id: "pay_2", captured: 40, outstanding: 40 })]
    const answer = await settleMoneyAfterCancel("order_1", {
      load: async () => ({ id: "order_1", status: "canceled", openFulfillments: 0, pickupPaymentLive: false, payments }),
      refund,
      releaseHold: async () => undefined,
      chargedAtStripe: async () => 0,
      bookCharge: async () => undefined,
      backAtStripe: async () => false,
      markMoneyLeft: async (_id, amount) => void marks.push(amount),
      logError: () => undefined,
    }, "just_canceled")
    expect([answer, marks]).toEqual([{ left: 40 }, [40]])
  })

  it("the amount could not be written either: it stops and names the amount", async () => {
    const { answer } = await run([card({ captured: 33490, outstanding: 33490 })], { refund: "no", mark: "database down" })
    expect(answer).toMatch(/le van mondva.*33490 Ft nem ment vissza.*Térítsd vissza kézzel/)
  })

  it("a hold left on the card: released now", async () => {
    expect(await run([card()])).toEqual({ answer: { left: 0 }, calls: ["release pay_1"], errors: [] })
  })

  // the charge went through and its answer was lost: Medusa deleted its record, so the shop shows nothing taken
  it("a hold that turns out to be charged is booked and refunded", async () => {
    const { answer, calls } = await run([card()], { release: "status of succeeded", charged: 33490 })
    expect(calls).toEqual(["release pay_1", "book pay_1 33490", "refund pay_1 33490"])
    expect(answer).toEqual({ left: 0 })
  })

  it("and when that refund fails, its amount is on the order", async () => {
    const { answer, calls } = await run([card()], { release: "status of succeeded", charged: 33490, refund: "no" })
    expect(calls.at(-1)).toBe("mark order_1 33490")
    expect(answer).toEqual({ left: 33490 })
  })

  it("a hold not released but not charged either: logged, nothing booked", async () => {
    const { answer, calls, errors } = await run([card()], { release: "timeout", charged: 0 })
    expect([answer, calls, errors.length]).toEqual([{ left: 0 }, ["release pay_1"], 1])
  })

  it("a hold not released, and Stripe does not answer: it stops, with the payment's Stripe id to look at", async () => {
    const { answer, errors } = await run([card()], { release: "timeout" })
    expect(answer).toMatch(/nem tudjuk, hogy a kártyát megterheltük-e \(pi_1: stripe could not be reached\)/)
    expect(errors).toHaveLength(1)
  })

  it("only a card has a hold: cash on delivery is left alone", async () => {
    expect((await run([card({ provider_id: "pp_acropora_cod" })])).calls).toEqual([])
  })

  it("an order that cannot be read is not a settled one", async () => {
    expect((await run("unreadable")).answer).toMatch(/nem sikerült ellenőrizni.*database down/)
  })
})
