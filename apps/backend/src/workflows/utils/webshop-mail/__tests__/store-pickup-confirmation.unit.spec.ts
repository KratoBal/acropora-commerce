import { resolveShippingOptionRoleBindings } from "../../shipping-option-roles"
import { orderMailOperations } from "../operations"
import { type MailOrder, renderOrderPlacedMail } from "../order-placed-mail"

/*
  AN ORDER COLLECTED IN THE SHOP HAS NO PARCEL (bolt-levelek dontes §1.1). Measured on the test shop (2026-12-28): the
  confirmation of two orders both collected in the shop spoke of a tracking number and of "the items to be shipped".
  Red when the delivery is not read off the order, or when the text promises a parcel nobody sends.
*/
const PICKUP = resolveShippingOptionRoleBindings().find((binding) => binding.role === "PICKUP")!.id

const load = async (shippingOptionId: string) => {
  // answers with the top-level fields the loader asked for, like the real query
  const order = {
    id: "order_1",
    display_id: 590,
    email: "vevo@example.test",
    total: 8000,
    items: [{ id: "i1", title: "Tengeri só", quantity: 1, total: 8000, original_total: 8000 }],
    shipping_methods: [{ id: "s1", name: "Szállítás", shipping_option_id: shippingOptionId, total: 0, original_total: 0 }],
    payment_collections: [],
  }
  const asked: string[] = []
  const container = {
    resolve: () => ({
      graph: async ({ fields }: { fields: string[] }) => {
        asked.push(...fields)
        const shipping = order.shipping_methods.map(({ shipping_option_id, ...rest }) =>
          fields.includes("shipping_methods.shipping_option_id") ? { ...rest, shipping_option_id } : rest
        )
        return { data: [{ ...order, shipping_methods: shipping }] }
      },
    }),
  }
  return (await orderMailOperations(container as never).loadOrder("order_1"))!
}

const order = (over: Partial<MailOrder>): MailOrder => ({
  display_id: 590,
  items: [{ title: "Tengeri só", quantity: 1, total: 8000 }],
  shipping: [],
  total: 8000,
  payment: "PAY_AT_STORE",
  pickup: false,
  ...over,
})
const text = (orders: MailOrder[]) => renderOrderPlacedMail(orders).text

const AT_STORE = "A rendelésedet a boltban veszed át. Szólunk, amikor elkészült."
const TRACKING = "A csomagszámot"
const PLACE = "Az átvétel helye: 1106 Budapest, Pesti Gábor utca 35. Nyitvatartás: Kedd-Péntek 10-18, Szombat 10-14, Vasárnap-Hétfő Zárva."

describe("the confirmation of an order collected in the shop", () => {
  it("the loader marks an order with the store pickup delivery, and no other", async () => {
    expect((await load(PICKUP)).store_pickup).toBe(true)
    expect((await load("so_gls")).store_pickup).toBeUndefined()
  })

  it("every part collected in the shop: no parcel, no tracking number, said once", () => {
    const mail = text([order({ store_pickup: true }), order({ display_id: 591, pickup: true, store_pickup: true })])
    expect(mail).toContain("mindkettőt a boltban veszed át")
    expect(mail).toContain("Rendelés #590 (átvétel a boltban)")
    expect(mail.split(AT_STORE)).toHaveLength(2)
    expect(mail).not.toContain(TRACKING)
    expect(mail).not.toContain("kiszállítandó")
    expect(mail).not.toContain("Az élő állatos rendelést")
  })

  it("mixed: one part shipped, one collected: the text is what it was", () => {
    const mail = text([order({}), order({ display_id: 591, pickup: true, store_pickup: true })])
    expect(mail).toContain("a kiszállítandó tételeké, és a boltban átvehetőké")
    expect(mail).toContain("Összekészítjük a rendelésedet. A csomagszámot a csomag feladása után küldjük.")
    expect(mail).toContain("Az élő állatos rendelést a boltban veszed át.")
    expect(mail).not.toContain(AT_STORE)
  })

  it("every part shipped: the tracking number is promised, the shop is not mentioned", () => {
    const mail = text([order({ payment: "ONLINE_CARD" })])
    expect(mail).toContain(TRACKING)
    expect(mail).not.toContain("boltban veszed át")
  })

  it("an advance bank transfer collected in the shop is prepared after the money, without a tracking number", () => {
    const mail = text([order({ payment: "BANK_TRANSFER", store_pickup: true })])
    expect(mail).toContain("A rendelésedet a befizetés beérkezése után állítjuk össze, és a boltban veszed át.")
    expect(mail).not.toContain(TRACKING)
  })

  it("names the place and the opening hours once when any part is collected in the shop, and not otherwise", () => {
    expect(text([order({ store_pickup: true })]).split(PLACE)).toHaveLength(2)
    expect(text([order({}), order({ display_id: 591, pickup: true, store_pickup: true })]).split(PLACE)).toHaveLength(2)
    expect(text([order({ payment: "ONLINE_CARD" })])).not.toContain("Nyitvatartás")
  })
})
