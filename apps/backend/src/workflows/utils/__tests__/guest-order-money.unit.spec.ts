import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { guestOrderOperations } from "../guest-order/operations"
import { guestOrderView } from "../guest-order/lookup"

/*
  THE GUEST PAGE'S LINES ADD UP TO ITS TOTAL. The page showed items and a total, with no shipping price, coupon or gift card
  between them. Red when the shipping price, the coupon or the card is missing from the answer, when a reduced line is sent
  without the price before the coupon, or when an ordinary order grows a key.
*/
const load = async (over: Record<string, unknown>) => {
  const order = {
    id: "order_1",
    display_id: 332,
    email: "vevo@example.test",
    created_at: "2026-12-25T00:00:00.000Z",
    total: 11500,
    currency_code: "huf",
    metadata: null,
    items: [{ id: "i1", title: "Haleledel", quantity: 1, total: 8000, original_total: 8000 }],
    shipping_methods: [{ id: "s1", name: "GLS házhozszállítás", total: 3500, original_total: 3500, data: null }],
    ...over,
  }
  const container = {
    resolve: (key: string) => {
      if (key === ContainerRegistrationKeys.QUERY) return { graph: async () => ({ data: [order] }) }
      throw new Error(`unexpected ${key}`)
    },
  } as never
  return guestOrderView((await guestOrderOperations(container).findByDisplayId(332))!, null)
}

describe("the guest order's money", () => {
  it("a coupon and a gift card: the shipping price, the prices before the coupon and both deductions", async () => {
    const view = await load({
      total: 0,
      items: [{ id: "i1", title: "Haleledel", quantity: 1, total: 7200, original_total: 8000 }],
      credit_lines: [{ id: "c1", reference: "gift_card", amount: 10700 }],
    })
    expect(view).toMatchObject({ total: 0, discount: 800, gift_card: 10700 })
    expect(view.items[0]).toMatchObject({ total: 7200, original_total: 8000 })
    expect(view.shipping).toMatchObject({ amount: 3500 })
    expect(view.shipping).not.toHaveProperty("original_amount")
  })

  it("a total a hair off zero is zero (the measured #332)", async () => {
    const view = await load({
      total: -6.1e-21,
      items: [{ id: "i1", title: "Haleledel", quantity: 1, total: 7200, original_total: 8000 }],
      credit_lines: [{ id: "c1", reference: "gift_card", amount: 10700 }],
    })
    expect(Object.is(view.total, 0)).toBe(true)
  })

  it("a free shipping coupon and points", async () => {
    const view = await load({
      total: 7000,
      shipping_methods: [{ id: "s1", name: "Foxpost", total: 0, original_total: 1150, data: null }],
      credit_lines: [{ id: "c1", reference: "loyalty_points", amount: 1000 }],
    })
    expect(view).toMatchObject({ discount: 1150, points_credit: 1000 })
    expect(view.shipping).toMatchObject({ amount: 0, original_amount: 1150 })
  })

  // a gift card order canceled in the admin: the answer the page decides by. Red if the flag is missing, or if a canceled
  // 0 Ft collection still counts as captured (Medusa 2.24.2 does not)
  it("a canceled gift card order: the order's own flag, without a collection and with a canceled 0 Ft one", async () => {
    const card = { total: 0, status: "canceled", credit_lines: [{ id: "c1", reference: "gift_card", amount: 11500 }] }
    const none = await load({ ...card, payment_collections: [] })
    expect(none).toMatchObject({ canceled: true, payment_status: "not_paid", gift_card: 11500 })
    const zero = await load({
      ...card,
      payment_collections: [{ status: "canceled", amount: 0, captured_amount: 0, refunded_amount: 0, payments: [] }],
    })
    expect(zero).toMatchObject({ canceled: true, payment_status: "canceled" })
    expect(await load({ status: "pending" })).not.toHaveProperty("canceled")
  })

  it("an ordinary order carries none of the deductions", async () => {
    const view = await load({})
    for (const key of ["discount", "gift_card", "points_credit"]) expect(view).not.toHaveProperty(key)
    expect(view.items[0]).not.toHaveProperty("original_total")
    expect(view.shipping).toMatchObject({ amount: 3500 })
  })
})
