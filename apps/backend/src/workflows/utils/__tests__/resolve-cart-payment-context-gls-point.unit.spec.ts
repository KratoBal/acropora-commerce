import { resolveCartPaymentContext } from "../resolve-cart-payment-context"
import { resolveShippingOptionRoleBindings } from "../shipping-option-roles"
import { SHIPPING_PAYMENT_RULE_SEED } from "../shipping-payment-rules"

/*
  CASH ON DELIVERY ONLY WHERE THE CHOSEN POINT TAKES MONEY (acrobot 85288). WHAT TURNS THIS RED: cash on delivery offered at a point that
  accepts neither cash nor card; taken away from a point that takes either, or from one that says nothing; the point not read when the
  caller did not bring the method's data.
*/
const GLS_HOME = resolveShippingOptionRoleBindings().find((b) => b.role === "GLS_NORMAL")!.id
const pont = (features?: string[]) => ({ gls_pickup_point: { id: "p", ...(features ? { features } : {}) } })

const containerWith = (storedMethods: unknown[] = [], reads: string[] = []) => ({
  resolve: (key: string) =>
    key === "query"
      ? {
          graph: async ({ fields }: { fields: string[] }) => {
            reads.push(fields.join(","))
            return { data: [{ id: "cart_1", shipping_methods: storedMethods }] }
          },
        }
      : { listShippingPaymentRules: async () => SHIPPING_PAYMENT_RULE_SEED },
})

const rolesWith = async (data: unknown) =>
  (
    await resolveCartPaymentContext(
      { id: "cart_1", items: [{ metadata: null }], shipping_methods: [{ shipping_option_id: GLS_HOME, data }] },
      containerWith(),
    )
  ).allowed_payment_roles

describe("cash on delivery and the chosen GLS point", () => {
  it("goes away where the point takes neither cash nor card", async () => {
    expect(await rolesWith(pont(["delivery", "pickup"]))).toEqual(["ONLINE_CARD", "BANK_TRANSFER"])
  })

  it.each([
    ["both", pont(["delivery", "acceptsCash", "acceptsCard"])],
    ["card only", pont(["delivery", "acceptsCard"])],
    ["cash only", pont(["delivery", "acceptsCash"])],
    ["a point that says nothing", pont()],
    ["no point at all", {}],
  ])("stays: %s", async (_name, data) => {
    expect(await rolesWith(data)).toContain("COD")
  })

  it("reads the method's data when the caller did not bring it", async () => {
    const reads: string[] = []
    const context = await resolveCartPaymentContext(
      { id: "cart_1", items: [{ metadata: null }], shipping_methods: [{ shipping_option_id: GLS_HOME }] },
      containerWith([{ data: pont(["delivery"]) }], reads),
    )
    expect(context.allowed_payment_roles).not.toContain("COD")
    expect(reads).toEqual(["id,shipping_methods.data"])
  })
})
