import { capGiftCardCredit } from "../cap-gift-card-credit"

/*
  THE CART REFRESH FITS THE CARD'S CREDIT, BOTH WAYS (cards 495c0007 and 0a1b0ee6). What turns this red: the card's balance not read
  (a dearer cart keeps its credit); the card read by anything but the credit's `reference_id`; a card that cannot be read raising
  the credit, or throwing out of the hook (every cart operation passes here).
*/
type Card = { status: string; balance: number; expires_at: string | null; currency_code: string }

function container(cart: Record<string, unknown>, card: Card | Error) {
  const deleted: string[][] = []
  const created: Record<string, unknown>[][] = []
  const asked: string[] = []
  return {
    deleted,
    created,
    asked,
    resolve: (key: string) => {
      if (key === "query") return { graph: async () => ({ data: [cart] }) }
      if (key === "cart")
        return {
          deleteCreditLines: async (ids: string[]) => void deleted.push(ids),
          createCreditLines: async (rows: Record<string, unknown>[]) => void created.push(rows),
        }
      if (key === "gift_card")
        return {
          retrieveGiftCard: async (id: string) => {
            asked.push(id)
            if (card instanceof Error) throw card
            return card
          },
        }
      throw new Error(`unexpected ${key}`)
    },
  }
}
const logger = { info: () => undefined, error: () => undefined } as never
// the test shop's cart after the shipping and the cash-on-delivery fee: 2 100 before credits, 500 credited
const dearer = {
  id: "cart_1",
  currency_code: "huf",
  total: 1600,
  credit_line_total: 500,
  credit_lines: [
    { id: "cl_1", amount: 500, reference: "gift_card", reference_id: "gcard_1", metadata: { code_last4: "4VJC", cart_id: "cart_1" } },
  ],
}
const active: Card = { status: "active", balance: 50_000, expires_at: null, currency_code: "huf" }

describe("capGiftCardCredit", () => {
  it("raises the credit of a cart that got dearer, to what is left, reading the card behind the credit", async () => {
    const c = container(dearer, active)
    await capGiftCardCredit("cart_1", c as never, logger)
    expect(c.asked).toEqual(["gcard_1"])
    expect(c.deleted).toEqual([["cl_1"]])
    expect(c.created).toEqual([
      [
        {
          cart_id: "cart_1",
          amount: 2100,
          reference: "gift_card",
          reference_id: "gcard_1",
          metadata: { code_last4: "4VJC", cart_id: "cart_1" },
        },
      ],
    ])
  })

  it("a card that cannot be read, or is disabled, leaves the credit as it is, and nothing throws", async () => {
    for (const card of [new Error("db down"), { ...active, status: "disabled" }]) {
      const c = container(dearer, card)
      await expect(capGiftCardCredit("cart_1", c as never, logger)).resolves.toBeUndefined()
      expect([c.deleted, c.created]).toEqual([[], []])
    }
  })
})
