import { GIFT_CARD_FIELDS, publicGiftCard } from "../helpers"

/*
  WHAT A SCREEN SEES OF A CARD. What turns red: the code's hash leaves the shop; a sold card's order (`order_id`) or its origin
  (`source`) is missing, so the OS cannot find the sale's advance invoice when the card is redeemed (OS card fc2b3d19, S5).
*/
describe("publicGiftCard", () => {
  const card = {
    id: "gcard_1",
    code_hash: "secret-hash",
    code_last4: "9Q71",
    currency_code: "huf",
    initial_amount: 5000,
    balance: 5000,
    status: "active",
    expires_at: "2027-12-14T00:00:00.000Z",
    recipient_email: "a@example.hu",
    note: "Webshop #175",
    issued_by: null,
    created_at: "2026-12-14T10:00:00.000Z",
    source: "sale",
    order_id: "order_01M9T58SS540DEXNXPHGWQA7Y8",
  }

  it("carries a sold card's order and origin", () => {
    const shown = publicGiftCard(card)
    expect(shown.source).toBe("sale")
    expect(shown.order_id).toBe("order_01M9T58SS540DEXNXPHGWQA7Y8")
  })

  it("an OS-issued card has no order: both are null, not missing", () => {
    const shown = publicGiftCard({ ...card, source: null, order_id: null })
    expect(shown).toHaveProperty("source", null)
    expect(shown).toHaveProperty("order_id", null)
  })

  it("never the code's hash", () => {
    expect(publicGiftCard(card)).not.toHaveProperty("code_hash")
    expect(GIFT_CARD_FIELDS).not.toContain("code_hash")
  })
})
