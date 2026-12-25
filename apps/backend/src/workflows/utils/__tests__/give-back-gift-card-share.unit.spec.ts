import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { GIFT_CARD_MODULE } from "../../../modules/gift-card"
import { refundAmountOf } from "../../../modules/gift-card/refund-amount"
import { giveBackGiftCardShare } from "../give-back-order-credits"

/*
  THE CANCELLATION'S KEY NAMES THE CREDIT LINE, AND THE LINE'S ID CHANGES WITH EVERY ORDER VERSION (barracuda on #1252). So the
  key alone does not stop a second give-back (an unsuccessful close, then a later cancel): the card's ledger does. Red: the
  second run puts money on the card again.
*/
describe("giveBackGiftCardShare", () => {
  it("makes no money when it runs again after the line got a new id", async () => {
    let lineId = "cl_1"
    let refunded = 0
    const keys = new Set<string>()
    const services: Record<string, unknown> = {
      [ContainerRegistrationKeys.LOGGER]: { info: () => undefined, warn: () => undefined, error: jest.fn() },
      [ContainerRegistrationKeys.QUERY]: {
        graph: async () => ({
          data: [
            {
              credit_lines: [
                { id: lineId, amount: 12000, reference: "gift_card", reference_id: "gc_1", metadata: { cart_id: "cart_1" } },
              ],
            },
          ],
        }),
      },
      // the ledger's own rule (`refund_`), over a redemption of 12 000
      [GIFT_CARD_MODULE]: {
        refundGiftCard: async (input: { amount: number; key: string; upToWhatIsLeft?: boolean }) => {
          if (keys.has(input.key)) return { repeated: true, refunded: 0 }
          keys.add(input.key)
          const amount = refundAmountOf({ requested: input.amount, redeemed: 12000, refunded, upToWhatIsLeft: input.upToWhatIsLeft })
          refunded += amount
          return { repeated: false, refunded: amount }
        },
      },
    }
    const container = { resolve: (name: string) => services[name] } as never

    await giveBackGiftCardShare(container, "order_1", "closed unsuccessfully (not cancelled)")
    lineId = "cl_1_v3"
    await giveBackGiftCardShare(container, "order_1")

    expect(keys.size).toBe(2)
    expect(refunded).toBe(12000)
  })
})
