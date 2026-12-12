import {
  buildGiftCardPurchaseLine,
  cartHasGiftCardPurchase,
  cartHasGoods,
  giftCardMixRefusal,
  GIFT_CARD_DENOMINATIONS_HUF,
  isGiftCardPurchaseLine,
  validateGiftCardPurchase,
} from "../gift-card-purchase"

/*
  BUYING A GIFT CARD, THE CART LINE (card fc2b3d19, S1; Balázs 2026-12-12). WHAT TURNS THIS RED: a fixed amount refused, or a free amount
  outside the Admin's limits taken, or a fraction; the text or the "from" longer than its limit taken (counted in characters, not bytes);
  a card without a recipient taken unless it goes to the buyer, or a recipient kept when it does; a send time in the past or more than a
  year ahead taken; the line shipped, discountable, not tax-inclusive or without its marker; goods and a gift card in one cart; a fee
  line counted as goods.
*/
const LIMITS = { minHuf: 3_000, maxHuf: 200_000 }
const NOW = new Date("2026-12-12T18:00:00.000Z")
const valid = {
  design_id: "fenyes-korall",
  amount: 10_000,
  message: "Boldog karácsonyt!",
  from_name: "Emese",
  recipient_email: " Anna@Example.hu ",
  send_at: "2026-12-24T08:00:00+01:00",
}
const check = (over: Record<string, unknown>) => validateGiftCardPurchase({ ...valid, ...over }, LIMITS, NOW)
const codeOf = (over: Record<string, unknown>) => {
  const answer = check(over)
  return answer.ok ? null : answer.refusal.code
}

describe("validateGiftCardPurchase", () => {
  it("takes a full purchase, with the address in lower case and the time as UTC", () => {
    expect(check({})).toEqual({
      ok: true,
      purchase: {
        design_id: "fenyes-korall",
        amount: 10_000,
        message: "Boldog karácsonyt!",
        from_name: "Emese",
        recipient_email: "anna@example.hu",
        to_self: false,
        send_at: "2026-12-24T07:00:00.000Z",
      },
    })
  })

  it("the fixed amounts always, a free whole amount within the limits, nothing else", () => {
    for (const amount of GIFT_CARD_DENOMINATIONS_HUF) expect(codeOf({ amount })).toBeNull()
    expect(GIFT_CARD_DENOMINATIONS_HUF).toEqual([5_000, 10_000, 20_000, 50_000])
    expect(codeOf({ amount: 3_000 })).toBeNull()
    expect(codeOf({ amount: 200_000 })).toBeNull()
    for (const amount of [2_999, 200_001, 7_500.5, 0, -5_000, "10000"]) expect(codeOf({ amount })).toBe("gift_card_amount_invalid")
    // a fixed amount is taken even when the Admin's limits would not hold it
    expect(validateGiftCardPurchase({ ...valid, amount: 50_000 }, { minHuf: 3_000, maxHuf: 20_000 }, NOW).ok).toBe(true)
  })

  it("the text and the 'from' are counted in characters, and cut nowhere: over the limit is refused", () => {
    expect(codeOf({ message: "ő".repeat(200) })).toBeNull()
    expect(codeOf({ message: "ő".repeat(201) })).toBe("gift_card_message_too_long")
    expect(codeOf({ from_name: "ű".repeat(40) })).toBeNull()
    expect(codeOf({ from_name: "ű".repeat(41) })).toBe("gift_card_from_too_long")
    const empty = check({ message: undefined, from_name: undefined })
    expect(empty.ok && [empty.purchase.message, empty.purchase.from_name]).toEqual(["", ""])
  })

  it("a recipient is needed unless the card goes to the buyer, and then none is kept", () => {
    for (const recipient_email of [undefined, "", "nem-cim", "a@b"]) expect(codeOf({ recipient_email })).toBe("gift_card_recipient_invalid")
    const self = check({ to_self: true, recipient_email: "anna@example.hu" })
    expect(self.ok && [self.purchase.to_self, self.purchase.recipient_email]).toEqual([true, null])
    // only a real true turns it on
    expect(codeOf({ to_self: "true", recipient_email: "" })).toBe("gift_card_recipient_invalid")
  })

  it("the send time: none is 'as soon as paid'; a few minutes back is now; further back or over a year ahead is refused", () => {
    const none = check({ send_at: null })
    expect(none.ok && none.purchase.send_at).toBeNull()
    expect(codeOf({ send_at: "2026-12-12T17:56:00.000Z" })).toBeNull()
    expect(codeOf({ send_at: "2026-12-12T17:50:00.000Z" })).toBe("gift_card_send_at_invalid")
    expect(codeOf({ send_at: "2027-12-12T17:59:00.000Z" })).toBeNull()
    expect(codeOf({ send_at: "2027-12-12T18:01:00.000Z" })).toBe("gift_card_send_at_invalid")
    for (const send_at of ["holnap", 12345]) expect(codeOf({ send_at })).toBe("gift_card_send_at_invalid")
  })

  it("a design id is a short slug: its existence is S3's", () => {
    for (const design_id of ["", "Nagybetu", "a".repeat(41), "../x", undefined]) expect(codeOf({ design_id })).toBe("gift_card_design_invalid")
    expect(codeOf({ design_id: "d1" })).toBeNull()
  })
})

describe("the line and the cart", () => {
  const checked = check({})
  const line = checked.ok ? buildGiftCardPurchaseLine(checked.purchase) : null

  it("is a custom, unshipped, undiscountable, tax-inclusive line of the face value, marked and carrying the choices", () => {
    expect(line).toEqual({
      title: "Ajándékkártya",
      quantity: 1,
      unit_price: 10_000,
      is_custom_price: true,
      is_tax_inclusive: true,
      requires_shipping: false,
      is_discountable: false,
      metadata: {
        acropora_line_item_kind: "gift_card",
        acropora_gift_card_purchase: checked.ok ? checked.purchase : null,
      },
    })
  })

  it("tells a gift card, goods and a fee apart", () => {
    const fee = { metadata: { acropora_line_item_kind: "fee" } }
    const goods = { variant_id: "v1", metadata: null }
    expect(isGiftCardPurchaseLine(line)).toBe(true)
    expect([cartHasGiftCardPurchase([goods, fee]), cartHasGoods([line, fee]), cartHasGoods([goods])]).toEqual([false, false, true])
  })

  it("refuses goods into a gift-card cart and a gift card into a cart of goods; fees do not count", () => {
    const fee = { metadata: { acropora_line_item_kind: "fee" } }
    const goods = { variant_id: "v1" }
    expect(giftCardMixRefusal([line], [goods])?.code).toBe("gift_card_purchase_mixed_cart")
    expect(giftCardMixRefusal([goods], [line])?.code).toBe("gift_card_purchase_mixed_cart")
    expect(giftCardMixRefusal([], [line, goods])?.code).toBe("gift_card_purchase_mixed_cart")
    expect(giftCardMixRefusal([line], [fee])).toBeNull()
    expect(giftCardMixRefusal([fee], [line])).toBeNull()
    expect(giftCardMixRefusal([goods], [goods])).toBeNull()
    expect(giftCardMixRefusal([], [line])).toBeNull()
  })
})
