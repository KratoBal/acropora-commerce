import { orderMailOperations, shippedMailOperations } from "../operations"
import { englishShippingName } from "../shipping-name"
import { resolveShippingOptionRoleBindings } from "../../shipping-option-roles"

/*
  THE NAMES IN THE ORDER MAIL (test shop, 2026-12-28): an English mail said "Shipping: GLS házhozszállítás", and a
  variant that only repeats the product with a double space printed the name twice. Red when either comes back.
*/
const HOME = "so_01M0K6P7P1Z9XQQANXE2FRATR7"

// the fake answers with what the loader asked for, as the real query does: the language and the option's id included
const containerWith = (order: Record<string, unknown>) =>
  ({
    resolve: (key: string) => {
      if (key !== "query") throw new Error(`unexpected ${key}`)
      return {
        graph: async ({ fields }: { fields: string[] }) => {
          const roots = new Set(fields.map((field) => field.split(".")[0]!.replace(/^[*+]/, "")))
          const data = Object.fromEntries(Object.entries(order).filter(([name]) => roots.has(name))) as {
            shipping_methods?: Record<string, unknown>[]
          }
          if (!fields.includes("shipping_methods.shipping_option_id")) {
            data.shipping_methods = data.shipping_methods?.map(({ shipping_option_id: _, ...method }) => method)
          }
          return { data: [data] }
        },
      }
    },
  }) as never

const order = (locale: "hu" | "en") => ({
  id: "order_1",
  display_id: 601,
  email: "vevo@example.test",
  total: 11500,
  metadata: { storefront_locale: locale },
  items: [
    {
      id: "i1",
      title: "Szárazkő (élőkőből) /kg",
      product_title: "Szárazkő (élőkőből) /kg",
      variant_title: "Szárazkő  (élőkőből) /kg",
      quantity: 1,
      total: 8000,
      original_total: 8000,
    },
  ],
  shipping_methods: [{ id: "s1", name: "GLS házhozszállítás", shipping_option_id: HOME, total: 3500, original_total: 3500 }],
  payment_collections: [],
})

describe("the names in the order mail", () => {
  const before = { ...process.env }
  beforeEach(() => {
    process.env.ACROPORA_WEBSHOP_MAIL_RENDERER = "os"
    process.env.ACROPORA_WEBSHOP_MAIL_ENGLISH = "on"
  })
  afterEach(() => {
    process.env = { ...before }
  })

  it.each([
    ["en", "GLS home delivery"],
    ["hu", "GLS házhozszállítás"],
  ] as const)("a %s order: the delivery method as that shop shows it, and the product's name once", async (locale, name) => {
    const loaded = await orderMailOperations(containerWith(order(locale))).loadOrder("order_1")
    expect(loaded!.shipping.map((method) => method.name)).toEqual([name])
    expect(loaded!.items.map((item) => item.title)).toEqual(["Szárazkő (élőkőből) /kg"])

    const shipped = await shippedMailOperations(containerWith(order(locale))).loadOrder("order_1")
    expect(shipped!.method_name).toBe(name)
  })

  // 9e7194e8: the fee line's stored title is Hungarian, and the English mail printed it
  it.each([
    ["en", "Cash on delivery fee"],
    ["hu", "Utánvét kezelési díj"],
  ] as const)("a %s order: the cash on delivery fee's line in the order's language", async (locale, title) => {
    const base = order(locale)
    const withFee = {
      ...base,
      items: [
        ...base.items,
        {
          id: "i_fee",
          title: "Utánvét kezelési díj",
          product_title: "",
          variant_title: "",
          quantity: 1,
          total: 450,
          original_total: 450,
          metadata: { acropora_line_item_kind: "fee", fee_type: "cash_on_delivery" },
        },
      ],
    }
    const loaded = await orderMailOperations(containerWith(withFee)).loadOrder("order_1")
    expect(loaded!.items.map((item) => item.title)).toEqual(["Szárazkő (élőkőből) /kg", title])
  })

  it("every delivery option the shop knows has its English name; an unknown one keeps its own", () => {
    const env = {
      ACROPORA_SO_MPL_HOME: "so_mpl_home",
      ACROPORA_SO_MPL_POSTAPONT: "so_mpl_postapont",
      ACROPORA_SO_MPL_LOCKER: "so_mpl_locker",
    }
    const names = resolveShippingOptionRoleBindings(env).map((binding) =>
      englishShippingName({ name: binding.name, shipping_option_id: binding.id }, env)
    )
    expect(names).toHaveLength(9)
    expect(names.filter((name) => /[áéíóöőúüű]/i.test(name))).toEqual([])
    expect(names.slice(0, 3)).toEqual(["Pickup in the store", "GLS home delivery", "GLS pickup point"])
    expect(names.slice(5)).toEqual(["FOXPOST", "MPL home delivery", "MPL Postapont pickup point", "MPL parcel locker"])
    expect(englishShippingName({ name: "Saját futár", shipping_option_id: "so_unknown" }, env)).toBe("Saját futár")
  })
})
