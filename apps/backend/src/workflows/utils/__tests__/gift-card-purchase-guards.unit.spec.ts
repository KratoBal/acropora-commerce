import { assertGiftCardAddAllowed, assertGiftCardCartPlaceable } from "../gift-card-purchase-guards"

/*
  THE GIFT-CARD CART'S GUARDS IN THE HOOKS (card fc2b3d19, S1). WHAT TURNS THIS RED: goods added to a gift-card cart, or a gift card to a
  cart of goods; the cart read for an addition that cannot mix (a fee); a gift-card cart placed with goods, a gift card or points on it;
  an ordinary cart stopped.
*/
const giftLine = { metadata: { acropora_line_item_kind: "gift_card" } }
const goods = { variant_id: "v1", metadata: null }
const containerWith = (cart: unknown, reads: string[] = []) => ({
  resolve: () => ({
    graph: async ({ filters }: { filters: { id: string } }) => {
      reads.push(filters.id)
      return { data: cart ? [cart] : [] }
    },
  }),
})

describe("assertGiftCardAddAllowed", () => {
  it("refuses goods into a gift-card cart and a gift card into a cart of goods", async () => {
    await expect(assertGiftCardAddAllowed("c1", [goods], containerWith({ items: [giftLine] }))).rejects.toThrow(/külön kosárban/)
    await expect(assertGiftCardAddAllowed("c1", [giftLine], containerWith({ items: [goods] }))).rejects.toThrow(/külön kosárban/)
  })

  it("lets the same kind in, and does not even read the cart for a fee", async () => {
    await expect(assertGiftCardAddAllowed("c1", [goods], containerWith({ items: [goods] }))).resolves.toBeUndefined()
    const reads: string[] = []
    await assertGiftCardAddAllowed("c1", [{ metadata: { acropora_line_item_kind: "fee" } }], containerWith({ items: [] }, reads))
    expect(reads).toEqual([])
  })
})

describe("assertGiftCardCartPlaceable", () => {
  it("an ordinary cart is not its matter", async () => {
    await expect(
      assertGiftCardCartPlaceable("c1", containerWith({ items: [goods], credit_lines: [{ reference: "gift_card" }] })),
    ).resolves.toBeUndefined()
  })

  it("a gift-card cart is placed alone and paid by card only", async () => {
    await expect(assertGiftCardCartPlaceable("c1", containerWith({ items: [giftLine], credit_lines: [] }))).resolves.toBeUndefined()
    await expect(assertGiftCardCartPlaceable("c1", containerWith({ items: [giftLine, goods] }))).rejects.toThrow(/külön kosárban/)
    for (const reference of ["gift_card", "loyalty_points"])
      await expect(
        assertGiftCardCartPlaceable("c1", containerWith({ items: [giftLine], credit_lines: [{ reference }] })),
      ).rejects.toThrow(/csak bankkártyával/)
  })
})
