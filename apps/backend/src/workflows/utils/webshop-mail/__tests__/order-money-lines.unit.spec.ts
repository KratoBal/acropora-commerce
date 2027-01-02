import { BigNumber } from "@medusajs/framework/utils"

import { orderMailOperations } from "../operations"
import { renderOrderPlacedMail, type MailOrder } from "../order-placed-mail"

/*
  THE MAIL'S LINES ADD UP TO ITS TOTAL. Measured on the test shop (2026-12-25): a gift-card order said "Fizetendő: 48 500
  Ft" under an 87 000 Ft item with nothing between; a card that paid all printed "Fizetendő: 0 Ft" and no way of paying;
  a coupon was nowhere. Red when a card, a coupon or points are missing from the facts or from the text, or when a coupon
  is shown and the line above it is already reduced.
*/
// the fake answers with the fields the loader ASKED for, as the real query does: a field the code reads and forgets to ask
// for is missing here too (the order's language was read from a `metadata` nobody asked for)
const asked = (order: unknown, fields: string[]) => {
  const roots = new Set(fields.map((field) => field.split(".")[0]!.replace(/^[*+]/, "")))
  return Object.fromEntries(Object.entries(order as Record<string, unknown>).filter(([key]) => roots.has(key)))
}
const containerWith = (order: unknown) =>
  ({
    resolve: (key: string) => {
      if (key === "query") return { graph: async ({ fields }: { fields: string[] }) => ({ data: [asked(order, fields)] }) }
      throw new Error(`unexpected ${key}`)
    },
  }) as never

const load = async (extra: Record<string, unknown>) => {
  const loaded = await orderMailOperations(
    containerWith({
      id: "order_1",
      display_id: 330,
      email: "vevo@example.test",
      total: 0,
      items: [{ id: "i1", title: "Haleledel", quantity: 1, total: 8000, original_total: 8000 }],
      shipping_methods: [{ id: "s1", name: "GLS házhozszállítás", total: 3500, original_total: 3500 }],
      payment_collections: [],
      ...extra,
    })
  ).loadOrder("order_1")
  const { id: _id, email: _email, ...order } = loaded!
  return { ...order, pickup: false } as MailOrder
}

const lines = (order: MailOrder) =>
  renderOrderPlacedMail([order])
    .text.split("\n")
    .filter((line) => line.startsWith("- "))
    .map((line) => line.replace(/\s/g, " "))

describe("the money lines of the order mail", () => {
  it("a gift card that paid all: its own line, and it is the way of paying", async () => {
    const order = await load({
      total: 0,
      credit_lines: [{ id: "c1", reference: "gift_card", amount: new BigNumber(11500) }],
    })
    expect(order.gift_card).toBe(11500)
    expect(lines(order)).toEqual([
      "- Haleledel × 1: 8 000 Ft",
      "- Szállítás: GLS házhozszállítás, 3 500 Ft",
      "- Ajándékkártya: -11 500 Ft",
      "- Fizetendő: 0 Ft",
      "- Fizetés: Ajándékkártya",
    ])
  })

  it("a coupon: the line at its price before it, the discount on its own line", async () => {
    const order = await load({
      total: 10700,
      items: [{ id: "i1", title: "Haleledel", quantity: 1, total: 7200, original_total: new BigNumber(8000) }],
    })
    expect(order.items[0]).toMatchObject({ total: 7200, original_total: 8000 })
    expect(order.discount).toBe(800)
    expect(lines(order).slice(0, 4)).toEqual([
      "- Haleledel × 1: 8 000 Ft",
      "- Szállítás: GLS házhozszállítás, 3 500 Ft",
      "- Kedvezmény: -800 Ft",
      "- Fizetendő: 10 700 Ft",
    ])
  })

  // the measured order (#332): a coupon and a card paid all, and Medusa's summed total was -6.1e-21, not 0
  it("a coupon and a card that paid all, with a total a hair off zero: 0, and the card is the way of paying", async () => {
    const order = await load({
      total: new BigNumber("-0.0000000000000000000061"),
      items: [{ id: "i1", title: "Haleledel", quantity: 1, total: 7200, original_total: 8000 }],
      credit_lines: [{ id: "c1", reference: "gift_card", amount: 10700 }],
    })
    expect(Object.is(order.total, 0)).toBe(true)
    expect(lines(order)).toEqual([
      "- Haleledel × 1: 8 000 Ft",
      "- Szállítás: GLS házhozszállítás, 3 500 Ft",
      "- Kedvezmény: -800 Ft",
      "- Ajándékkártya: -10 700 Ft",
      "- Fizetendő: 0 Ft",
      "- Fizetés: Ajándékkártya",
    ])
  })

  it("a free-shipping coupon counts too, and points stand on their own line", async () => {
    const order = await load({
      total: 7000,
      shipping_methods: [{ id: "s1", name: "Foxpost", total: 0, original_total: 1150 }],
      credit_lines: [{ id: "c1", reference: "loyalty_points", amount: 1000 }],
    })
    expect([order.discount, order.points_credit, order.gift_card]).toEqual([1150, 1000, undefined])
    expect(lines(order)).toEqual(expect.arrayContaining(["- Szállítás: Foxpost, 1 150 Ft", "- Kedvezmény: -1 150 Ft", "- Hűségpont: -1 000 Ft"]))
  })

  it("money given back stands on its own line, so the lines add up to the total", async () => {
    const order = await load({ total: 9000, credit_lines: [{ id: "c1", reference: "payment_collection", amount: 2500 }] })
    expect(order.refunded).toBe(2500)
    expect(lines(order)).toEqual(expect.arrayContaining(["- Visszatérítve: -2 500 Ft", "- Fizetendő: 9 000 Ft"]))
  })

  it("a canceled order says nothing of money given back", async () => {
    const order = await load({ status: "canceled", total: 0, credit_lines: [{ id: "c1", reference: "payment_collection", amount: 11500 }] })
    expect(order).not.toHaveProperty("refunded")
  })

  it("an ordinary order carries none of the new keys, and reads as before", async () => {
    const order = await load({ total: 11500, payment_collections: [] })
    expect(Object.keys(order).sort()).toEqual(["display_id", "items", "payment", "pickup", "shipping", "total"])
    expect(Object.keys(order.items[0]).sort()).toEqual(["quantity", "title", "total"])
    expect(lines(order)).toEqual(["- Haleledel × 1: 8 000 Ft", "- Szállítás: GLS házhozszállítás, 3 500 Ft", "- Fizetendő: 11 500 Ft"])
  })
})

/*
  A GIFT-CARD ORDER'S LETTER SPEAKS OF NO PARCEL (card 125456f5). Red when the loader does not mark a gift-card-only order,
  marks one with goods, or the letter still says it is packed or that a tracking number comes.
*/
describe("the confirmation of a gift-card order", () => {
  const card = { id: "i1", title: "Ajándékkártya", quantity: 1, total: 10000, original_total: 10000, metadata: { acropora_line_item_kind: "gift_card" } }

  it("is marked digital, says it goes by e-mail, and nothing of a parcel", async () => {
    const order = await load({ total: 10000, items: [card], shipping_methods: [] })
    expect(order.digital).toBe(true)
    const { text, html } = renderOrderPlacedMail([order])
    for (const body of [text, html]) {
      expect(body).toContain("Az ajándékkártyát e-mailben küldjük el: azonnal, vagy a választott időpontban.")
      for (const word of ["Összekészítjük", "csomagszám", "Szállítás", "csomag"]) expect(body).not.toContain(word)
    }
  })

  // the card is captured right after the order (gift-card-purchase-run.ts), not when something is fulfilled
  it("a card payment: it says the price is charged at once, not at fulfilment", async () => {
    const order = await load({ total: 10000, items: [card], shipping_methods: [] })
    const { text } = renderOrderPlacedMail([{ ...order, payment: "ONLINE_CARD" }])
    expect(text).toContain("Az ajándékkártya árát a rendelés után azonnal levonjuk a kártyádról.")
    expect(text).not.toContain("amikor a rendelést teljesítjük")
  })

  it("goods (also beside a card) keep the packing sentence and are not marked", async () => {
    const goods = { id: "i2", title: "Haleledel", quantity: 1, total: 8000, original_total: 8000 }
    for (const items of [[goods], [card, goods]]) {
      const order = await load({ total: 11500, items })
      expect(order.digital).toBeUndefined()
      expect(renderOrderPlacedMail([order]).text).toContain("Összekészítjük a rendelésedet.")
    }
  })
})

/* THE NAME OF A BOUGHT GIFT CARD'S LINE (card 125456f5): the shop writes it in Hungarian; an English mail from the OS names it in English. */
describe("a gift card's line in an English mail", () => {
  const card = { id: "i1", title: "Ajándékkártya", quantity: 1, total: 10000, original_total: 10000, metadata: { acropora_line_item_kind: "gift_card" } }
  const title = async (locale: string | undefined, over: Record<string, string> = {}) => {
    const env = { ACROPORA_WEBSHOP_MAIL_RENDERER: "os", ACROPORA_WEBSHOP_MAIL_ENGLISH: "on", ...over }
    const before = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]))
    Object.assign(process.env, env)
    try {
      const order = await load({ total: 10000, items: [card], shipping_methods: [], metadata: locale ? { storefront_locale: locale } : null })
      return order.items[0]!.title
    } finally {
      for (const [key, value] of Object.entries(before)) {
        if (value === undefined) delete process.env[key]
        else process.env[key] = value
      }
    }
  }

  it('is "Gift card" for an English order', async () => {
    expect(await title("en")).toBe("Gift card")
  })

  it("stays Hungarian for a Hungarian order, and where the mail itself is Hungarian", async () => {
    expect(await title(undefined)).toBe("Ajándékkártya")
    expect(await title("hu")).toBe("Ajándékkártya")
    expect(await title("en", { ACROPORA_WEBSHOP_MAIL_ENGLISH: "off" })).toBe("Ajándékkártya")
    expect(await title("en", { ACROPORA_WEBSHOP_MAIL_RENDERER: "" })).toBe("Ajándékkártya")
  })
})
