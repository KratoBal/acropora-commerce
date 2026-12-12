import { resolveCartPaymentContext } from "../resolve-cart-payment-context"
import { resolveShippingOptionRoleBindings } from "../shipping-option-roles"
import { SHIPPING_PAYMENT_RULE_SEED } from "../shipping-payment-rules"

/*
  A GIFT-CARD CART IS PAID BY CARD ONLY (card fc2b3d19, S1; Balázs: "kizárólag bankkártyával"). The offer, the placement check and the fee
  state all read this one answer. WHAT TURNS THIS RED: a gift-card cart offered cash on delivery, a transfer or the shop payment; a
  gift-card cart offered nothing because it has no shipping method; the lines' metadata not read when the caller did not bring it; an
  ordinary cart changed.
*/
const GLS_HOME = resolveShippingOptionRoleBindings().find((b) => b.role === "GLS_NORMAL")!.id
const giftLine = { metadata: { acropora_line_item_kind: "gift_card" } }
const goodsLine = { metadata: null }

const containerWith = (storedItems: unknown[], reads: string[] = []) => ({
  resolve: (key: string) =>
    key === "query"
      ? {
          graph: async ({ fields }: { fields: string[] }) => {
            reads.push(fields.join(","))
            return { data: [{ id: "cart_1", items: storedItems }] }
          },
        }
      : { listShippingPaymentRules: async () => SHIPPING_PAYMENT_RULE_SEED },
})

describe("resolveCartPaymentContext for a gift-card cart", () => {
  it("offers the card only, with no shipping method at all", async () => {
    const context = await resolveCartPaymentContext({ id: "cart_1", items: [giftLine] }, containerWith([]))
    expect(context.allowed_payment_roles).toEqual(["ONLINE_CARD"])
    expect(context.cash_on_delivery_fee).toBe(0)
  })

  it("offers the card only even if a shipping method were on it", async () => {
    const context = await resolveCartPaymentContext(
      { id: "cart_1", items: [giftLine], shipping_methods: [{ shipping_option_id: GLS_HOME }] },
      containerWith([]),
    )
    expect(context.allowed_payment_roles).toEqual(["ONLINE_CARD"])
  })

  it("reads the lines when the caller did not bring their metadata", async () => {
    const reads: string[] = []
    const context = await resolveCartPaymentContext({ id: "cart_1" }, containerWith([giftLine], reads))
    expect(context.allowed_payment_roles).toEqual(["ONLINE_CARD"])
    expect(reads).toEqual(["id,items.metadata"])
  })

  it("leaves an ordinary cart to the shipping method's table", async () => {
    const shipped = await resolveCartPaymentContext(
      { id: "cart_1", items: [goodsLine], shipping_methods: [{ shipping_option_id: GLS_HOME }] },
      containerWith([]),
    )
    expect(shipped.allowed_payment_roles).toEqual(["ONLINE_CARD", "COD", "BANK_TRANSFER"])
    const none = await resolveCartPaymentContext({ id: "cart_1", items: [goodsLine] }, containerWith([]))
    expect(none.allowed_payment_roles).toEqual([])
  })
})
