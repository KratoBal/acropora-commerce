import type { CancelOrderFacts, CancelPayment, StripeMoney } from "../order-cancel-guard"
import { noteMoneyAfterCancel, type MoneyAfterCancelOperations } from "../money-after-cancel"

/*
  WHAT TURNS THIS RED (card ebd2383d; measured 2026-12-29: 11 of 284 orders ended canceled with the money kept, and nothing said so):
  captured money left after the cancel not written on the order with its amount; a refund asked for here, where a person may have paid
  already; a person asked to pay back what Stripe has sent back; a charge the shop never booked passing as a released hold; an order or a
  payment that could not be read passing as settled.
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
const kept = card({ captured: 33490, outstanding: 33490 })
const run = async (payments: CancelPayment[] | "gone" | "unreadable", stripe: StripeMoney | "silent" = "silent", markFails = false) => {
  const calls: string[] = []
  const errors: string[] = []
  const facts = { id: "order_1", status: "canceled", openFulfillments: 0, pickupPaymentLive: false } satisfies Partial<CancelOrderFacts>
  const ops: MoneyAfterCancelOperations = {
    load: async () => {
      if (payments === "unreadable") throw new Error("database down")
      return payments === "gone" ? null : { ...facts, payments }
    },
    atStripe: async () => {
      if (stripe === "silent") throw new Error("stripe could not be reached")
      return stripe
    },
    bookCharge: async (id, amount) => void calls.push(`book ${id} ${amount}`),
    markMoneyLeft: async (id, amount) => {
      calls.push(`mark ${id} ${amount}`)
      if (markFails) throw new Error("database down")
    },
    logError: (message) => void errors.push(message),
  }
  const answer = await noteMoneyAfterCancel("order_1", ops).catch((error: Error) => error.message)
  return { answer, calls, errors: errors.length }
}

describe("noteMoneyAfterCancel", () => {
  it("nothing left (released, or captured and refunded): writes nothing, and Stripe is not asked", async () => {
    const done = [card({ canceled: true }), card({ id: "pay_2", captured: 5000 })]
    expect(await run(done)).toEqual({ answer: { left: 0 }, calls: [], errors: 0 })
    expect(await run("gone")).toEqual({ answer: { left: 0 }, calls: [], errors: 0 })
  })

  it("captured money left is written on the order; nothing is refunded", async () => {
    expect(await run([kept], { charged: 33490, left: 33490 })).toEqual({ answer: { left: 33490 }, calls: ["mark order_1 33490"], errors: 1 })
  })

  it("only what Stripe still has: a refund made at Stripe is not asked for by hand", async () => {
    expect(await run([kept], { charged: 33490, left: 0 })).toEqual({ answer: { left: 0 }, calls: [], errors: 0 })
    expect((await run([kept], { charged: 33490, left: 10000 })).calls).toEqual(["mark order_1 10000"])
    // two orders' money together on a mixed cart's intent is an upper bound, not this order's
    expect((await run([kept], { charged: 33490, left: 50000 })).calls).toEqual(["mark order_1 33490"])
  })

  it("Stripe silent on captured money: a person is asked", async () => {
    expect((await run([kept])).calls).toEqual(["mark order_1 33490"])
  })

  it("money outside Stripe is the shop's own number", async () => {
    const transfer = { ...kept, provider_id: "pp_acropora_transfer" }
    expect((await run([transfer, kept], { charged: 33490, left: 0 })).calls).toEqual(["mark order_1 33490"])
  })

  it("a hold that turns out to be charged is booked, or the OS could not show it, and written down", async () => {
    expect(await run([card()], { charged: 33490, left: 33490 })).toEqual({
      answer: { left: 33490 },
      calls: ["book pay_1 33490", "mark order_1 33490"],
      errors: 2,
    })
  })

  it("a hold not released, with nothing taken or all of it back: logged only", async () => {
    expect(await run([card()], { charged: 0, left: 0 })).toEqual({ answer: { left: 0 }, calls: [], errors: 1 })
    expect(await run([card()], { charged: 33490, left: 0 })).toEqual({ answer: { left: 0 }, calls: [], errors: 1 })
  })

  it("a hold not released, and Stripe does not answer: it stops, with the payment's Stripe id to look at", async () => {
    expect((await run([card()])).answer).toMatch(/nem tudjuk, hogy a kártyát megterheltük-e \(pi_1: stripe could not be reached\)/)
  })

  it("only a card has a hold: cash on delivery is left alone", async () => {
    expect(await run([card({ provider_id: "pp_acropora_cod" })])).toEqual({ answer: { left: 0 }, calls: [], errors: 0 })
  })

  it("an amount that could not be written, or an order that cannot be read, stops with a sentence", async () => {
    expect((await run([kept], "silent", true)).answer).toMatch(/le van mondva.*33490 Ft nem ment vissza.*Térítsd vissza kézzel/)
    expect((await run("unreadable")).answer).toMatch(/nem sikerült ellenőrizni.*database down/)
  })
})
