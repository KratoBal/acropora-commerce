import orderCanceledSoldGiftCard, { config } from "../order-canceled-sold-gift-card"

/**
 * THE SOLD GIFT CARD IS TAKEN BACK ONCE MORE AFTER THE CANCELLATION (card 2f06b6cb). Red: the event not being `order.canceled`; the
 * recall not asked as the one AFTER the cancellation (then a card paid with stays on); an order without a gift card logging anything;
 * a card paid with in between not being an error that names the order, the card and the amount; a failure thrown out of the subscriber
 * (the cancellation stands) or logged without saying that the card may still pay.
 */
const run = async (recall: unknown, data: { id?: string } = { id: "order_1" }) => {
  const logger = { info: jest.fn(), error: jest.fn() }
  const recallPurchasedGiftCard = jest.fn(async (..._args: unknown[]) => {
    if (recall instanceof Error) throw recall
    return recall
  })
  const container = { resolve: (key: string) => (key === "logger" ? logger : { recallPurchasedGiftCard }) }
  await orderCanceledSoldGiftCard({ event: { data }, container } as never)
  return { logger, recallPurchasedGiftCard }
}

describe("orderCanceledSoldGiftCard", () => {
  it("listens to order.canceled, and asks for the recall after the cancellation", async () => {
    expect(config.event).toBe("order.canceled")
    const { recallPurchasedGiftCard } = await run({ action: "none" })
    expect(recallPurchasedGiftCard.mock.calls).toEqual([["order_1", "after_cancel"]])
  })

  it("an order that sold no gift card logs nothing; an event without an order asks nothing", async () => {
    const { logger } = await run({ action: "none" })
    expect(logger.info).not.toHaveBeenCalled()
    expect(logger.error).not.toHaveBeenCalled()
    expect((await run({ action: "none" }, {})).recallPurchasedGiftCard).not.toHaveBeenCalled()
  })

  it("says what happened to the card: switched off, or never issued", async () => {
    expect((await run({ action: "recalled", card_disabled: true })).logger.info).toHaveBeenCalledWith(expect.stringMatching(/order_1.*switched off/))
    expect((await run({ action: "recalled", card_disabled: false })).logger.info).toHaveBeenCalledWith(expect.stringMatching(/order_1.*will not be issued/))
  })

  it("a card paid with before it went off is an error with the order, the card and the amount to settle", async () => {
    const { logger } = await run({ action: "spent", spent: 2100, code_last4: "PTFP" })
    expect(logger.error).toHaveBeenCalledWith(expect.stringMatching(/order_1.*PTFP.*2100.*by hand/))
    expect(logger.info).not.toHaveBeenCalled()
  })

  it("a failure is logged with what may still be live, never thrown", async () => {
    const { logger } = await run(new Error("db down"))
    expect(logger.error).toHaveBeenCalledWith(expect.stringMatching(/order_1.*may still pay.*db down.*by hand/))
  })
})
