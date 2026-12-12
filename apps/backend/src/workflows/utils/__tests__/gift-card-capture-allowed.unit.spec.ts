import { giftCardCaptureAllowed } from "../gift-card-purchase-operations"

/* THE GIFT CARD JOB TAKES MONEY ONLY WITH A TEST KEY, or once gift cards are live (acrobot 71288). MI PIROSÍT: egy éles kulcs a kapcsoló nélkül is terhel; egy üres vagy félig teszt-alakú kulcs átmegy. */
describe("where the gift card job may capture", () => {
  it("a Stripe test key: yes; a live key or none: no, unless the live switch is on", () => {
    expect(giftCardCaptureAllowed({ STRIPE_API_KEY: "sk_test_abc123" })).toBe(true)
    expect(giftCardCaptureAllowed({ STRIPE_API_KEY: "sk_live_abc123" })).toBe(false)
    expect(giftCardCaptureAllowed({ STRIPE_API_KEY: "rk_test_abc123" })).toBe(false)
    expect(giftCardCaptureAllowed({})).toBe(false)
    expect(giftCardCaptureAllowed({ STRIPE_API_KEY: "sk_live_abc123", ACROPORA_GIFT_CARD_LIVE: "on" })).toBe(true)
    expect(giftCardCaptureAllowed({ STRIPE_API_KEY: "sk_live_abc123", ACROPORA_GIFT_CARD_LIVE: "yes" })).toBe(false)
  })
})
