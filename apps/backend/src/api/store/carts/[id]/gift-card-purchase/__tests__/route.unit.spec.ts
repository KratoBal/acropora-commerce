const deleted: unknown[] = []
const added: any[] = []
jest.mock("@medusajs/medusa/core-flows", () => ({
  deleteLineItemsWorkflow: () => ({ run: async ({ input }: any) => void deleted.push(input) }),
  addToCartWorkflow: () => ({ run: async ({ input }: any) => void added.push(input) }),
}))

import middlewares from "../../../../../middlewares"
import { POST } from "../route"
import { StorePostCartGiftCardPurchase } from "../validators"

/*
  POST /store/carts/:id/gift-card-purchase (card fc2b3d19, S1). WHAT TURNS THIS RED: a refusal without its code; a gift card put next to
  goods, or onto a cart a gift card or points already pay; a choice the rules refuse added anyway; the Admin's limits not read; a second
  card added beside the first instead of replacing it; the route left unvalidated or taking unknown keys.
*/
const body = { design_id: "d1", amount: 10_000, message: "Boldog születésnapot!", from_name: "Emese", recipient_email: "anna@example.hu" }
const cartRow = (over: Record<string, unknown> = {}) => ({ id: "cart_1", completed_at: null, items: [], credit_lines: [], ...over })
const call = async (
  cart: Record<string, unknown> | null,
  sent: Record<string, unknown> = body,
  settingRows: unknown[] = [],
  activeDesigns: string[] = [],
) => {
  const res: any = { statusCode: 200 }
  res.status = (code: number) => ((res.statusCode = code), res)
  res.json = (b: unknown) => ((res.body = b), res)
  await POST(
    {
      params: { id: "cart_1" },
      validatedBody: sent,
      scope: {
        resolve: (key: string) =>
          key === "query"
            ? { graph: async () => ({ data: cart ? [cart] : [] }) }
            : key === "gift_card"
              ? { listGiftCardDesigns: async () => activeDesigns.map((slug) => ({ slug })) }
              : { listCommerceSettings: async ({ key: wanted }: { key: string }) => (settingRows as any[]).filter((r) => r.key === wanted) },
      },
    } as never,
    res,
  )
  return res
}

const ENV = { ...process.env }
/** The shop as `STRIPE_API_KEY` and `ACROPORA_GIFT_CARD_LIVE` make it. */
const shopWith = (key: string, live?: string) => {
  process.env.STRIPE_API_KEY = key
  if (live === undefined) delete process.env.ACROPORA_GIFT_CARD_LIVE
  else process.env.ACROPORA_GIFT_CARD_LIVE = live
}
afterAll(() => {
  process.env = ENV
})

beforeEach(() => {
  // the test shop: a Stripe test key, the live switch not set
  shopWith("sk_test_abc123")
  deleted.length = 0
  added.length = 0
})

describe("POST /store/carts/:id/gift-card-purchase", () => {
  it("adds the card as a line, with what the customer chose", async () => {
    const res = await call(cartRow())
    expect(res.statusCode).toBe(200)
    expect(added).toHaveLength(1)
    expect(added[0].cart_id).toBe("cart_1")
    expect(added[0].items).toHaveLength(1)
    expect(added[0].items[0]).toMatchObject({
      title: "Ajándékkártya",
      unit_price: 10_000,
      requires_shipping: false,
      metadata: { acropora_line_item_kind: "gift_card", acropora_gift_card_purchase: { recipient_email: "anna@example.hu", design_id: "d1" } },
    })
    expect(res.body.gift_card_purchase.amount).toBe(10_000)
    expect(deleted).toEqual([])
  })

  it("replaces an earlier card instead of adding a second", async () => {
    await call(cartRow({ items: [{ id: "li_old", metadata: { acropora_line_item_kind: "gift_card" } }] }))
    expect(deleted).toEqual([{ cart_id: "cart_1", ids: ["li_old"] }])
    expect(added).toHaveLength(1)
  })

  it("every refusal has its code, and nothing is written", async () => {
    const answers = [
      await call(null),
      await call(cartRow({ completed_at: "2026-12-12T18:00:00Z" })),
      await call(cartRow({ items: [{ id: "li_1", variant_id: "v1", metadata: null }] })),
      await call(cartRow({ credit_lines: [{ reference: "gift_card" }] })),
      await call(cartRow({ credit_lines: [{ reference: "loyalty_points" }] })),
      await call(cartRow(), { ...body, amount: 1_000 }),
      await call(cartRow(), { ...body, recipient_email: "" }),
    ]
    expect(answers.map((a) => [a.statusCode, a.body.code])).toEqual([
      [404, "cart_not_found"],
      [409, "cart_already_ordered"],
      [409, "gift_card_purchase_mixed_cart"],
      [409, "gift_card_purchase_no_credit"],
      [409, "gift_card_purchase_no_credit"],
      [400, "gift_card_amount_invalid"],
      [400, "gift_card_recipient_invalid"],
    ])
    for (const a of answers) expect(a.body.message).toMatch(/\S/)
    expect([deleted, added]).toEqual([[], []])
  })

  it("not on sale (a live key, the switch off): refused before the cart is read, whatever the designs are", async () => {
    for (const live of [undefined, "", "yes"]) {
      shopWith("sk_live_abc123", live)
      for (const designs of [[], ["d1"]]) {
        const res = await call(null, body, [], designs)
        expect([res.statusCode, res.body]).toEqual([409, { code: "gift_card_sale_off", message: "Ajándékkártya most nem vásárolható." }])
      }
    }
    expect([deleted, added]).toEqual([[], []])
  })

  it("on sale with a live key: only a design the OS wrote, never a trial one", async () => {
    shopWith("sk_live_abc123", "on")
    const trial = await call(cartRow())
    expect([trial.statusCode, trial.body.code]).toEqual([400, "gift_card_design_invalid"])
    expect(added).toEqual([])
    expect((await call(cartRow(), body, [], ["d1"])).statusCode).toBe(200)
    expect(added).toHaveLength(1)
  })

  it("the free amount's limits come from the Admin", async () => {
    const refused = await call(cartRow(), { ...body, amount: 4_000 }, [{ key: "gift_card_amount_min_huf", value: 4_500 }])
    expect(refused.body.code).toBe("gift_card_amount_invalid")
    const taken = await call(cartRow(), { ...body, amount: 250_000 }, [{ key: "gift_card_amount_max_huf", value: 300_000 }])
    expect(taken.statusCode).toBe(200)
  })

  it("is validated on its route, and the shape refuses an unknown key", () => {
    const route = middlewares.routes?.find(
      (r) => r.matcher === "/store/carts/:id/gift-card-purchase" && (r as { methods?: string[] }).methods?.includes("POST"),
    )
    expect(route?.middlewares).toHaveLength(1)
    expect(StorePostCartGiftCardPurchase.safeParse(body).success).toBe(true)
    expect(StorePostCartGiftCardPurchase.safeParse({ ...body, price: 1 }).success).toBe(false)
    expect(StorePostCartGiftCardPurchase.safeParse({ ...body, amount: "10000" }).success).toBe(false)
  })
})

/*
  THE DESIGNS ON OFFER (S3). MI PIROSÍT: a beállított dizájnok mellett egy nem kínált dizájn is a kosárba kerül; vagy dizájnok
  nélkül (a kirakat próbakártyái) a vásárlás elakad.
*/
describe("POST /store/carts/:id/gift-card-purchase, the designs on offer", () => {
  it("once the OS wrote designs, only an active one is taken", async () => {
    const refused = await call(cartRow(), body, [], ["karacsony", "korall"])
    expect(refused.statusCode).toBe(400)
    expect(refused.body.code).toBe("gift_card_design_invalid")
    expect(added).toEqual([])
    const ok = await call(cartRow(), { ...body, design_id: "korall" }, [], ["karacsony", "korall"])
    expect(ok.statusCode).toBe(200)
    expect(added).toHaveLength(1)
  })

  it("with no design written, any well-formed design passes (S1)", async () => {
    expect((await call(cartRow(), body, [], [])).statusCode).toBe(200)
  })
})
