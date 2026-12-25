import { Modules } from "@medusajs/framework/utils"

import { COMMERCE_SETTINGS_MODULE } from "../../../../modules/commerce-settings"
import { deliverShopMail } from "../deliver"
import { giftCardSurplusMail, renderGiftCardSurplusMail } from "../gift-card-surplus-mail"

/*
  THE MAIL ABOUT THE MONEY BACK ON A GIFT CARD (card 8580f7f4). RED: it does not name the sum or the card, it goes while nobody
  turned it on, or a second run sends it under another key.
*/
const facts = { display_id: 38, amount: 1500, code_last4: "A1B2", expires_at: new Date("2027-12-24T11:00:00Z") }
const now = new Date("2026-12-25T11:00:00Z")

describe("the gift card surplus mail", () => {
  it("names the sum, the order and the end of the card's code, and until when the card can be used", () => {
    const mail = renderGiftCardSurplusMail(facts, now)
    expect(mail.subject).toBe("Visszaírás az ajándékkártyádra (#38)")
    expect(mail.text).toMatch(/1[\s ]500[\s ]Ft/)
    expect(mail.text).toContain("a kód vége: A1B2")
    expect(mail.text).toContain("2027. december 24-ig")
  })

  it("says no date for a card without one, or one that has passed", () => {
    for (const expires_at of [null, new Date("2026-01-01T00:00:00Z")])
      expect(renderGiftCardSurplusMail({ ...facts, expires_at }, now).text).not.toContain("-ig")
  })

  const mail = () =>
    giftCardSurplusMail({ ...facts, order_id: "order_1", email: "vevo@example.hu", key: "surplus:order_1:gc_1:v2" }, now)

  it("is keyed by the write-back, so the same one is never sent twice", () => {
    expect(mail()).toMatchObject({
      to: "vevo@example.hu",
      template: "gift-card-surplus",
      resource_id: "order_1",
      idempotency_key: "gift-card-surplus:surplus:order_1:gc_1:v2",
    })
  })

  it("is off until the shop's switch or its environment turns it on", async () => {
    const createNotifications = jest.fn(async () => undefined)
    const send = (rows: Record<string, string>, env: Record<string, string> = {}) =>
      deliverShopMail(
        {
          resolve: (name: string) => {
            if (name === COMMERCE_SETTINGS_MODULE)
              return {
                listCommerceSettings: async (filters: { key?: string }) =>
                  Object.entries(rows)
                    .filter(([key]) => !filters?.key || filters.key === key)
                    .map(([key, value]) => ({ key, value })),
              }
            if (name === Modules.NOTIFICATION) return { createNotifications }
            throw new Error(`not resolvable in this test: ${name}`)
          },
        } as never,
        mail(),
        { ACROPORA_SHOP_ENV: "production", ...env } as NodeJS.ProcessEnv
      )

    expect(await send({})).toMatchObject({ sent: false, skipped: true })
    expect(createNotifications).not.toHaveBeenCalled()
    expect(await send({ mail_event_gift_card_surplus: "1" })).toEqual({ sent: true })
    expect(await send({}, { ACROPORA_GIFT_CARD_SURPLUS_MAIL: "on" })).toEqual({ sent: true })
    expect(createNotifications).toHaveBeenCalledTimes(2)
  })
})
