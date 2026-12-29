import type { GiftCardRecall } from "../../../modules/gift-card/service"
import { type CancelOrderFacts, type CancelPayment, type StripeMoney, prepareOrderCancel } from "../order-cancel-guard"

/**
 * THE ORDER CANCEL GUARD (acrobot 25694, 25696; stage #25 canceled with its
 * money kept, Medusa's own refund failed silently). What must fail: a cancel
 * that runs although its refund failed; a captured payment not refunded before
 * the cancel; a refund before a cancel Medusa would refuse anyway; a mixed
 * cart's shipped order canceled while the pickup part rides on its hold (4a);
 * an ordinary or a pickup order held back.
 */
const payment = (over: Partial<CancelPayment> = {}): CancelPayment => ({
  id: "pay_1",
  outstanding: 0,
  captured: 0,
  canceled: false,
  data: { id: "pi_1" },
  ...over,
})
const order = (over: Partial<CancelOrderFacts> = {}): CancelOrderFacts => ({
  id: "order_1",
  status: "pending",
  openFulfillments: 0,
  payments: [payment()],
  pickupPaymentLive: false,
  ...over,
})
const opsFor = (facts: CancelOrderFacts | null, fail?: string, recall: GiftCardRecall | Error = { action: "none" }, announceFail?: string, stripe?: StripeMoney | Error) => {
  /** every step that moves something, in order */
  const steps: string[] = []
  const refunds: string[] = []
  const marked: string[] = []
  const announced: string[][] = []
  return {
    refunds,
    marked,
    announced,
    steps,
    ops: {
      underPickupLock: <T,>(_orderId: string, job: (announce: () => Promise<void>) => Promise<T>) =>
        job(async () => {
          if (announceFail) throw new Error(announceFail)
          steps.push("announce")
          announced.push([...refunds, ...marked])
        }),
      load: async () => facts,
      recallGiftCard: async (id: string) => {
        steps.push(`recall ${id}`)
        if (recall instanceof Error) throw recall
        return recall
      },
      refund: async (id: string, amount: number) => {
        steps.push(`refund ${id}`)
        if (fail) throw new Error(fail)
        refunds.push(`${id} ${amount}`)
      },
      // by default Stripe says what the shop's records say
      atStripe: async (asked: CancelPayment) => {
        if (stripe instanceof Error) throw stripe
        return stripe ?? { charged: asked.captured, left: asked.outstanding }
      },
      bookCharge: async (id: string, amount: number) => {
        steps.push(`book ${id} ${amount}`)
      },
      markSentBackBefore: async (id: string) => {
        if (fail) throw new Error(fail)
        marked.push(id)
      },
    },
  }
}
const JOINT = { id: "pi_joint", stripe_share: { transactionId: "pi_joint", total: 25800, own: 17300 } }
const JOINED = { id: "pi_joint", stripe_share: { transactionId: "pi_joint", total: 25800, own: 8500, joined: true } }

describe("prepareOrderCancel", () => {
  it("refunds the captured money first, then lets the cancel run", async () => {
    const { ops, refunds } = opsFor(order({ payments: [payment({ captured: 22600, outstanding: 22600 })] }))
    expect(await prepareOrderCancel("order_1", ops)).toEqual({
      action: "pass",
      refunded: [{ paymentId: "pay_1", amount: 22600 }],
    })
    expect(refunds).toEqual(["pay_1 22600"])
  })

  // red: a transfer sent back whole before the cancellation reads as money still here, and is sent twice (card 2fa085b0)
  it("marks the order when a payment had gone back whole, and only then; a mark that cannot be written stops the cancel", async () => {
    const back = payment({ captured: 5000, outstanding: 0 })
    const part = payment({ id: "pay_2", captured: 5000, outstanding: 2000 })
    const marks = async (payments: CancelPayment[]) => {
      const { ops, marked } = opsFor(order({ payments }))
      await prepareOrderCancel("order_1", ops)
      return marked
    }
    expect(await marks([back])).toEqual(["order_1"])
    expect(await marks([part])).toEqual([])
    expect(await marks([payment()])).toEqual([])
    expect(await marks([{ ...back, canceled: true }])).toEqual([])
    const { ops, refunds } = opsFor(order({ payments: [back, part] }), "down")
    expect(await prepareOrderCancel("order_1", ops)).toEqual({ action: "refuse", message: expect.stringContaining("korábban már visszament") })
    expect(refunds).toEqual([])
  })

  it("a failed refund stops the cancel, and says why", async () => {
    const { ops } = opsFor(order({ payments: [payment({ captured: 22600, outstanding: 22600 })] }), "Stripe refused")
    const result = await prepareOrderCancel("order_1", ops)
    expect(result).toEqual({ action: "refuse", message: expect.stringContaining("Stripe refused") })
  })

  it("nothing is refunded for a cancel Medusa refuses anyway, or with nothing captured", async () => {
    for (const facts of [
      order({ status: "canceled", payments: [payment({ captured: 100, outstanding: 100 })] }),
      order({ status: "completed", payments: [payment({ captured: 100, outstanding: 100 })] }),
      order({ openFulfillments: 1, payments: [payment({ captured: 100, outstanding: 100 })] }),
      order(),
    ]) {
      const { ops, refunds } = opsFor(facts)
      expect((await prepareOrderCancel("order_1", ops)).action).toBe("pass")
      expect(refunds).toEqual([])
    }
  })

  it("a mixed cart's shipped order waits while the pickup part rides on its hold (4a)", async () => {
    const { ops, refunds } = opsFor(order({ payments: [payment({ data: JOINT })], pickupPaymentLive: true }))
    expect(await prepareOrderCancel("order_1", ops)).toEqual({
      action: "refuse",
      message: expect.stringContaining("Előbb a bolti rendelést töröld"),
    })
    expect(refunds).toEqual([])
  })

  it("once the pickup order is canceled, or once the shared payment is captured, the shipped order goes", async () => {
    const free = opsFor(order({ payments: [payment({ data: JOINT })], pickupPaymentLive: false }))
    expect((await prepareOrderCancel("order_1", free.ops)).action).toBe("pass")
    const captured = opsFor(
      order({ payments: [payment({ data: JOINT, captured: 17300, outstanding: 17300 })], pickupPaymentLive: true })
    )
    expect((await prepareOrderCancel("order_1", captured.ops)).action).toBe("pass")
    expect(captured.refunds).toEqual(["pay_1 17300"])
  })

  it("the pickup order itself is not held back", async () => {
    const { ops } = opsFor(order({ payments: [payment({ data: JOINED })], pickupPaymentLive: false }))
    expect((await prepareOrderCancel("order_1", ops)).action).toBe("pass")
  })
})

/*
  WHAT STRIPE SAYS, ASKED BEFORE THE CANCEL (card ebd2383d, acrobot 85451). What turns this red: a charge the shop never booked canceled
  away with the money kept; money that is back at Stripe already asked for again; a cancel going on while Stripe does not answer; the
  customer paid by hand AND to the card.
*/
describe("prepareOrderCancel asks Stripe what is still here", () => {
  const card = (over: Partial<CancelPayment> = {}) => payment({ provider_id: "pp_stripe_stripe", ...over })
  const kept = card({ captured: 22600, outstanding: 22600 })
  const run = async (payments: CancelPayment[], stripe?: StripeMoney | Error, over: Partial<CancelOrderFacts> = {}) => {
    const { ops, steps } = opsFor(order({ payments, ...over }), undefined, undefined, undefined, stripe)
    return { answer: await prepareOrderCancel("order_1", ops), steps }
  }
  const passed = (amount: number) => ({ action: "pass", refunded: amount ? [{ paymentId: "pay_1", amount }] : [] })

  it("a charge the shop has no record of is booked, then refunded", async () => {
    const { answer, steps } = await run([card()], { charged: 22600, left: 22600 })
    expect(steps).toEqual(["recall order_1", "announce", "book pay_1 22600", "refund pay_1"])
    expect(answer).toEqual(passed(22600))
  })

  it("a card that is only held, or was charged and paid back at Stripe: nothing is booked or refunded", async () => {
    for (const stripe of [{ charged: 0, left: 0 }, { charged: 22600, left: 0 }]) {
      const { answer, steps } = await run([card()], stripe)
      expect([steps, answer]).toEqual([["recall order_1", "announce"], passed(0)])
    }
  })

  it("only what is still at Stripe goes back, and never more than this order's own", async () => {
    expect((await run([kept], { charged: 22600, left: 0 })).answer).toEqual(passed(0))
    expect((await run([kept], { charged: 22600, left: 10000 })).answer).toEqual(passed(10000))
    expect((await run([kept], { charged: 22600, left: 90000 })).answer).toEqual(passed(22600))
  })

  it("Stripe does not answer: no cancel, and nothing has moved", async () => {
    for (const asked of [card(), kept]) {
      const { answer, steps } = await run([asked], new Error("stripe could not be reached"))
      expect(answer).toEqual({ action: "refuse", message: expect.stringMatching(/nem tudtuk megkérdezni a Stripe-tól.*could not be reached.*Pénz nem mozdult/) })
      expect(steps).toEqual([])
    }
  })

  it("money outside Stripe goes by the shop's records, and Stripe is not asked", async () => {
    const transfer = { ...kept, provider_id: "pp_acropora_transfer" }
    expect((await run([transfer], new Error("asked"))).answer).toEqual(passed(22600))
  })

  it("paid back by hand already: no refund to the card, and no cancel, whose own refund would do it", async () => {
    const { answer, steps } = await run([kept], undefined, { settledByHand: true })
    expect(answer).toEqual({ action: "refuse", message: expect.stringMatching(/kézi visszatérítése már rögzítve.*kétszer kapná meg/) })
    expect(steps).toEqual([])
    // sent back at Stripe by hand: nothing is left that could go twice
    expect((await run([kept], { charged: 22600, left: 0 }, { settledByHand: true })).answer).toEqual(passed(0))
  })
})

// the pickup completion must learn of the cancel before anything moves, and not at all when the cancel is refused
describe("announcing the cancel to the pickup completion", () => {
  it("is done before the first refund", async () => {
    const world = opsFor(order({ payments: [payment({ captured: 100, outstanding: 100 })] }))
    await prepareOrderCancel("order_1", world.ops)
    expect(world.announced).toEqual([[]])
    expect(world.refunds).toEqual(["pay_1 100"])
  })

  it.each([
    ["the pickup part rides on the hold", order({ pickupPaymentLive: true, payments: [payment({ data: JOINT })] })],
    ["Medusa refuses it: fulfilled", order({ openFulfillments: 1 })],
  ])("is not done when %s", async (_name, facts) => {
    const world = opsFor(facts)
    await prepareOrderCancel("order_1", world.ops)
    expect(world.announced).toEqual([])
  })
})

/**
 * AN ORDER THAT SOLD A GIFT CARD (card 2b58b824; measured on the test shop 2026-12-28: refunded, and the card still paid). Red: the
 * refund going before the card is off; money or the pickup announcement moving when the card was spent from or could not be switched
 * off; the recall running for a cancel that is refused anyway; the operator not told, at EVERY stop after the recall, that the card is
 * already off, or that the one not issued yet will not be (card 2f06b6cb); an order without a gift card hearing about one.
 */
describe("taking back the gift card the order sold", () => {
  const paidCard = order({ payments: [payment({ captured: 5000, outstanding: 5000 })] })

  it("switches the card off first, then refunds", async () => {
    const world = opsFor(paidCard, undefined, { action: "recalled", card_disabled: true })
    expect(await prepareOrderCancel("order_1", world.ops)).toEqual({
      action: "pass",
      refunded: [{ paymentId: "pay_1", amount: 5000 }],
      cardNote: " A kiadott ajándékkártya már ki van kapcsolva.",
    })
    expect(world.steps).toEqual(["recall order_1", "announce", "refund pay_1"])
  })

  it("a card already paid with stops the cancel: nothing moves, and the sentence names the card and the amount", async () => {
    const world = opsFor(paidCard, undefined, { action: "spent", spent: 2100, code_last4: "PTFP" })
    const result = await prepareOrderCancel("order_1", world.ops)
    expect(result).toEqual({ action: "refuse", message: expect.stringMatching(/…PTFP\) már fizettek 2100 Ft-ot/) })
    expect(world.steps).toEqual(["recall order_1"])
  })

  it("a card that cannot be switched off stops the cancel before any money moves", async () => {
    const world = opsFor(paidCard, undefined, new Error("db down"))
    expect(await prepareOrderCancel("order_1", world.ops)).toEqual({ action: "refuse", message: expect.stringContaining("db down") })
    expect(world.steps).toEqual(["recall order_1"])
  })

  const sentBack = order({ payments: [payment({ captured: 5000, outstanding: 0 })] })
  it.each([
    ["the refund fails", paidCard, /levont összeg visszatérítése nem sikerült \(down\)\./, undefined],
    ["the earlier refund cannot be noted", sentBack, /korábban már visszament \(down\)\. Próbáld újra\./, undefined],
    ["the pickup part cannot be told", paidCard, /bolti átvételes részének \(cart down\)\. Próbáld újra\./, "cart down"],
  ])("when %s, the sentence ends with what happened to the card", async (_name, facts, stop, announceFail) => {
    const said = async (recall: GiftCardRecall) => {
      const world = opsFor(facts, "down", recall, announceFail)
      const result = await prepareOrderCancel("order_1", world.ops)
      expect(world.refunds).toEqual([])
      return result.action === "refuse" ? result.message : ""
    }
    const withNote = (note: string) => new RegExp(`${stop.source}${note}$`)
    expect(await said({ action: "recalled", card_disabled: true })).toMatch(withNote(" A kiadott ajándékkártya már ki van kapcsolva\\."))
    expect(await said({ action: "recalled", card_disabled: false })).toMatch(
      withNote(" A benne vett ajándékkártya már nem kerül kiadásra, a lemondást fejezd be\\.")
    )
    expect(await said({ action: "none" })).toMatch(withNote(""))
  })

  it.each([
    ["Medusa refuses the cancel: completed", order({ status: "completed" })],
    ["the order is already canceled", order({ status: "canceled" })],
    ["the pickup part rides on the hold", order({ pickupPaymentLive: true, payments: [payment({ data: JOINT })] })],
  ])("the card is not touched when %s", async (_name, facts) => {
    const world = opsFor(facts, undefined, { action: "recalled", card_disabled: true })
    await prepareOrderCancel("order_1", world.ops)
    expect(world.steps).toEqual([])
  })
})
