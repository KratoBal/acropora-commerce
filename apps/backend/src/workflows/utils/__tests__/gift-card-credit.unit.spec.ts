import { amountOf, giftCardCreditPlan, giftCardCredits, usableGiftCardBalance } from "../gift-card-credit"

/*
  A GIFT CARD CREDIT ON A CART (card 495c0007). WHAT TURNS RED: a credit larger than what is left to pay stays (a
  negative total); a cart with nothing left to pay keeps its credit; a credit that fits is rewritten; the total before
  credits is read without adding the credits back (Medusa's total has them off already); another credit line is taken
  for a gift card.
*/
const line = (amount: unknown, over: Record<string, unknown> = {}) => ({
  id: "cl_1",
  amount,
  reference: "gift_card",
  reference_id: "gcard_1",
  metadata: { code_last4: "H4BW", cart_id: "cart_1" },
  ...over,
})

describe("giftCardCreditPlan", () => {
  it("keeps a credit that fits: total 26 000 with a 4 000 credit means 30 000 before credits", () => {
    expect(
      giftCardCreditPlan({ totalWithCredits: 26000, creditLineTotal: 4000, credits: [line(4000)] })
    ).toEqual({ action: "keep" })
  })

  it("caps a credit the cheaper cart no longer needs: 30 000 credit, the cart now 20 000", () => {
    // Medusa's total would read -10 000: 20 000 - 30 000
    expect(
      giftCardCreditPlan({ totalWithCredits: -10000, creditLineTotal: 30000, credits: [line(30000)] })
    ).toEqual({ action: "cap", amount: 20000, line: line(30000), removeIds: ["cl_1"] })
  })

  it("removes the credit when nothing is left to pay", () => {
    expect(
      giftCardCreditPlan({ totalWithCredits: -5000, creditLineTotal: 5000, credits: [line(5000)] })
    ).toEqual({ action: "remove", removeIds: ["cl_1"] })
  })

  it("keeps one card when two are there, capped", () => {
    expect(
      giftCardCreditPlan({
        totalWithCredits: 10000,
        creditLineTotal: 3000,
        credits: [line(2000), line(1000, { id: "cl_2", reference_id: "gcard_2" })],
      })
    ).toEqual({ action: "cap", amount: 2000, line: line(2000), removeIds: ["cl_1", "cl_2"] })
  })

  it("does nothing without a gift card", () => {
    expect(giftCardCreditPlan({ totalWithCredits: 1000, creditLineTotal: 0, credits: [] })).toEqual({
      action: "keep",
    })
  })
})

describe("giftCardCredits and amountOf", () => {
  it("takes only gift card lines, and reads Medusa's money shapes", () => {
    expect(giftCardCredits([line(1), line(2, { id: "cl_x", reference: "loyalty" }), null]).map((l) => l.id)).toEqual([
      "cl_1",
    ])
    expect([amountOf(4000), amountOf("4000"), amountOf({ value: "4000", precision: 20 }), amountOf(null)]).toEqual([
      4000, 4000, 4000, 0,
    ])
  })
})

/*
  RAISED WHEN THE CART GOT DEARER (card 0a1b0ee6): the test shop's case, 2026-12-14. A 50 000 Ft card put on a 500 Ft cart stayed at
  500 after the 1 150 Ft shipping and the 450 Ft cash-on-delivery fee. WHAT TURNS RED: a dearer cart keeping its credit while the card
  has the balance; a raise past the card's balance or past the total; a raise with an unknown balance (a card that could not be read).
*/
describe("giftCardCreditPlan: raising", () => {
  it("the test shop's case: the shipping and the fee come on, the 50 000 Ft card pays them too", () => {
    // 500 credit, the cart now 500 + 1 150 + 450 = 2 100 before credits, so Medusa's total is 1 600
    expect(
      giftCardCreditPlan({ totalWithCredits: 1600, creditLineTotal: 500, credits: [line(500)], cardBalance: 50_000 })
    ).toEqual({ action: "raise", amount: 2100, line: line(500), removeIds: ["cl_1"] })
  })

  it("up to the card's balance, not past it: a 1 000 Ft card on a 2 100 Ft cart pays 1 000", () => {
    expect(
      giftCardCreditPlan({ totalWithCredits: 1600, creditLineTotal: 500, credits: [line(500)], cardBalance: 1000 })
    ).toEqual({ action: "raise", amount: 1000, line: line(500), removeIds: ["cl_1"] })
  })

  it("keeps the credit when the card has no more, or its balance is unknown", () => {
    const at = (cardBalance: number | null | undefined) =>
      giftCardCreditPlan({ totalWithCredits: 1600, creditLineTotal: 500, credits: [line(500)], cardBalance })
    expect([at(500), at(null), at(undefined)]).toEqual([{ action: "keep" }, { action: "keep" }, { action: "keep" }])
  })

  it("a credit that already covers the whole cart is kept, whatever the balance", () => {
    expect(
      giftCardCreditPlan({ totalWithCredits: 0, creditLineTotal: 2100, credits: [line(2100)], cardBalance: 50_000 })
    ).toEqual({ action: "keep" })
  })

  it("a cheaper cart is still capped, with the balance known", () => {
    expect(
      giftCardCreditPlan({ totalWithCredits: -450, creditLineTotal: 2100, credits: [line(2100)], cardBalance: 50_000 })
    ).toEqual({ action: "cap", amount: 1650, line: line(2100), removeIds: ["cl_1"] })
  })
})

describe("usableGiftCardBalance", () => {
  const now = new Date("2026-12-14T18:00:00.000Z")
  const card = (over: Record<string, unknown> = {}) => ({
    status: "active",
    balance: 50_000,
    expires_at: null,
    currency_code: "huf",
    ...over,
  })
  it("an active card with a balance, not expired, in the cart's currency: its balance", () => {
    expect(usableGiftCardBalance(card(), "HUF", now)).toBe(50_000)
    expect(usableGiftCardBalance(card({ expires_at: "2026-12-15T00:00:00.000Z" }), "huf", now)).toBe(50_000)
  })
  it("otherwise null: no card, disabled, empty, expired, another currency", () => {
    expect([
      usableGiftCardBalance(null, "huf", now),
      usableGiftCardBalance(card({ status: "disabled" }), "huf", now),
      usableGiftCardBalance(card({ balance: 0 }), "huf", now),
      usableGiftCardBalance(card({ expires_at: "2026-12-14T17:59:59.000Z" }), "huf", now),
      usableGiftCardBalance(card(), "eur", now),
    ]).toEqual([null, null, null, null, null])
  })
})
