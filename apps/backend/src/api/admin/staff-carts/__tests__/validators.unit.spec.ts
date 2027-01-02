import { AdminChangeStaffCartContact, AdminCreateStaffCart, AdminSetStaffCartLine } from "../validators"

const base = { actor: "os_user_1", items: [{ variant_id: "variant_1", quantity: 1 }] }

describe("a telephone order's cart, what the shop takes", () => {
  it("takes an e-mail or a picked customer, one of the two", () => {
    expect(AdminCreateStaffCart.safeParse({ ...base, email: "teszt.vevo@example.com" }).success).toBe(true)
    expect(AdminCreateStaffCart.safeParse({ ...base, customer_id: "cus_kitalalt" }).success).toBe(true)
    expect(
      AdminCreateStaffCart.safeParse({ ...base, email: "teszt.vevo@example.com", customer_id: "cus_kitalalt" }).success
    ).toBe(false)
    expect(AdminCreateStaffCart.safeParse(base).success).toBe(false)
  })

  it.each([
    ["a price of the colleague's own", { items: [{ variant_id: "variant_1", quantity: 1, unit_price: 1 }] }],
    ["a line without a catalogue item", { items: [{ title: "Egyedi", quantity: 1 }] }],
    ["line metadata", { items: [{ variant_id: "variant_1", quantity: 1, metadata: {} }] }],
    ["cart metadata", { metadata: {} }],
    ["a discount code", { promo_codes: ["KOD"] }],
    ["a newsletter consent", { newsletter: true }],
    ["no item", { items: [] }],
  ])("refuses %s", (_name, over) => {
    expect(
      AdminCreateStaffCart.safeParse({ ...base, email: "teszt.vevo@example.com", ...over }).success
    ).toBe(false)
  })

  it.each(["Teszt Elek", "kollega@example.com", ""])("refuses %j as the actor: an internal id only", (actor) => {
    expect(AdminCreateStaffCart.safeParse({ ...base, actor, email: "teszt.vevo@example.com" }).success).toBe(false)
  })

  it("takes a corrected e-mail, address or both, and not an empty change", () => {
    const take = (body: object) => AdminChangeStaffCartContact.safeParse({ actor: "os_user_1", ...body }).success
    expect(take({ email: "jo.cim@example.com" })).toBe(true)
    expect(take({ shipping_address: { postal_code: "1111" } })).toBe(true)
    expect(take({})).toBe(false)
    expect(take({ customer_id: "cus_kitalalt" })).toBe(false)
  })

  it("takes 0 as a line's quantity, and no negative one", () => {
    expect(AdminSetStaffCartLine.safeParse({ quantity: 0 }).success).toBe(true)
    expect(AdminSetStaffCartLine.safeParse({ quantity: -1 }).success).toBe(false)
  })
})
