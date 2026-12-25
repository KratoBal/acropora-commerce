import { refundAmountOf } from "../refund-amount"

/*
  HOW MUCH A REFUND PUTS BACK (card d305e78a). Red: a refund can make money (more than is left of the redemption), or the
  cancellation of an order whose surplus already went back gives nothing instead of the rest.
*/
describe("refundAmountOf", () => {
  it("is what was asked, within what is left of the redemption", () => {
    expect(refundAmountOf({ requested: 500, redeemed: 12000, refunded: 0 })).toBe(500)
    expect(refundAmountOf({ requested: 11500, redeemed: 12000, refunded: 500 })).toBe(11500)
  })

  it("refuses more than is left", () => {
    expect(() => refundAmountOf({ requested: 12000, redeemed: 12000, refunded: 500 })).toThrow(/11500/)
  })

  it("gives the rest instead, when the caller asks for what is left", () => {
    expect(refundAmountOf({ requested: 12000, redeemed: 12000, refunded: 500, upToWhatIsLeft: true })).toBe(11500)
    expect(refundAmountOf({ requested: 300, redeemed: 12000, refunded: 500, upToWhatIsLeft: true })).toBe(300)
    expect(refundAmountOf({ requested: 12000, redeemed: 12000, refunded: 12000, upToWhatIsLeft: true })).toBe(0)
  })
})
