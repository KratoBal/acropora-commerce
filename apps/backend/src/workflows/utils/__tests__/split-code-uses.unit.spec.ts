import { releaseSharedCodeUses } from "../split-code-uses"

jest.mock("@medusajs/medusa/core-flows", () => ({
  updateCartPromotionsWorkflow: (container: any) => ({
    run: async ({ input }: any) => container.resolve("readd")(input),
  }),
}))

/**
 * One purchase is one use of a code (card 5e0756d5). The fake counts like
 * Medusa: a code gives a cart its discount only while the limit is not reached.
 */
type Promotion = { code: string; limit: number | null; used: number; campaign?: any }

const line = (...codes: string[]) => ({ adjustments: codes.map((code) => ({ code })) })

const promotion = (code: string, type = "percentage", allocation = "each") => ({
  code,
  application_method: { type, allocation },
})

const make = (promotions: Promotion[], shipped: any, pickup: any) => {
  const carts: Record<string, any> = {
    cart_s: { id: "cart_s", email: "a@example.com", customer_id: "cus_1", ...shipped },
    cart_p: { id: "cart_p", ...pickup },
  }
  const by = (code: string) => promotions.find((p) => p.code === code)!
  const calls: string[] = []
  const module = {
    listPromotions: async ({ code }: { code: string[] }) => code.map(by),
    revertUsage: async (actions: any[], context: any) => {
      calls.push(`revert ${actions.map((a) => `${a.code}:${a.amount}`).join(",")} ${context.customer_email}`)
      for (const a of actions) by(a.code).used = Math.max(0, by(a.code).used - 1)
    },
    registerUsage: async (actions: any[]) => {
      calls.push(`register ${actions.map((a) => a.code).join(",")}`)
      for (const a of actions) {
        const found = by(a.code)
        if (found.limit !== null && found.used + 1 > found.limit) throw new Error("Promotion usage exceeds the limit.")
        found.used += 1
      }
    },
  }
  // re-adding a code gives the pickup cart its discount only if the limit allows it
  const readd = ({ cart_id, promo_codes }: any) => {
    const allowed = promo_codes.filter((code: string) => by(code).limit === null || by(code).used < by(code).limit!)
    if (!carts[cart_id].refuses) carts[cart_id].items = [line(...allowed)]
  }
  const container: any = {
    resolve: (key: string) => {
      if (key === "query") return { graph: async ({ filters }: any) => ({ data: [carts[filters.id]] }) }
      if (key === "logger") return { warn: (message: string) => calls.push(`warn ${message}`) }
      if (key === "promotion") return module
      if (key === "readd") return readd
      throw new Error(`unexpected ${key}`)
    },
  }
  return { container, carts, calls, by }
}

const shippedWith = (...codes: string[]) => ({
  items: [line(...codes)],
  promotions: codes.map((code) => promotion(code)),
})

describe("releaseSharedCodeUses", () => {
  it("gives back the single use the shipped order took, so the pickup cart keeps the discount", async () => {
    const shop = make([{ code: "TIZ", limit: 1, used: 1 }], shippedWith("TIZ"), { items: [] })

    await releaseSharedCodeUses(shop.container, "cart_s", "cart_p")

    expect(shop.by("TIZ").used).toBe(0)
    expect(shop.carts.cart_p.items).toEqual([line("TIZ")])
    expect(shop.calls).toEqual(["revert TIZ:0 a@example.com"])
  })

  it("takes the use again when the caller says there is no pickup order", async () => {
    const shop = make([{ code: "TIZ", limit: 1, used: 1 }], shippedWith("TIZ"), { items: [] })

    const takeBack = await releaseSharedCodeUses(shop.container, "cart_s", "cart_p")
    await takeBack()

    expect(shop.by("TIZ").used).toBe(1)
  })

  it("counts it again at once when the pickup cart takes no discount from the code", async () => {
    const shop = make([{ code: "TIZ", limit: 1, used: 1 }], shippedWith("TIZ"), { items: [], refuses: true })

    const takeBack = await releaseSharedCodeUses(shop.container, "cart_s", "cart_p")

    expect(shop.by("TIZ").used).toBe(1)
    await takeBack()
    expect(shop.by("TIZ").used).toBe(1)
  })

  it("releases nothing the shipped order did not use, a sum not carried over, or a code without a count", async () => {
    const shop = make(
      [
        { code: "NEM", limit: 1, used: 1 },
        { code: "FIX", limit: 1, used: 1 },
        { code: "SZABAD", limit: null, used: 7 },
      ],
      {
        items: [line("FIX", "SZABAD")],
        promotions: [promotion("NEM"), promotion("FIX", "fixed", "across"), promotion("SZABAD")],
      },
      { items: [] }
    )

    await releaseSharedCodeUses(shop.container, "cart_s", "cart_p")

    expect(shop.calls).toEqual([])
    expect([shop.by("NEM").used, shop.by("FIX").used, shop.by("SZABAD").used]).toEqual([1, 1, 7])
  })

  it("releases a code whose campaign budget counts uses, not one with a spend budget only", async () => {
    const shop = make(
      [
        { code: "SZEMELYES", limit: null, used: 1, campaign: { budget: { type: "use_by_attribute" } } },
        { code: "KERET", limit: null, used: 4000, campaign: { budget: { type: "spend" } } },
      ],
      shippedWith("SZEMELYES", "KERET"),
      { items: [] }
    )

    await releaseSharedCodeUses(shop.container, "cart_s", "cart_p")

    expect(shop.calls).toEqual(["revert SZEMELYES:0 a@example.com"])
  })
})
