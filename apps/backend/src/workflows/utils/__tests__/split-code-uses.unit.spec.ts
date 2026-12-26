import { PICKUP_CODES_KEY, RELEASED_USES_KEY, recordPickupCodes, releaseSharedCodeUses } from "../split-code-uses"

jest.mock("@medusajs/medusa/core-flows", () => ({
  updateCartPromotionsWorkflow: (container: any) => ({
    run: async ({ input }: any) => container.resolve("readd")(input),
  }),
}))

/**
 * One purchase is one use of a code, and the pickup order is never dearer than
 * accepted (card 5e0756d5). The fake counts like Medusa: re-adding a code gives
 * a cart its discount only while the limit is not reached.
 */
type Promotion = { code: string; limit: number | null; used: number; campaign?: any; expired?: boolean }

const line = (...codes: string[]) => ({ adjustments: codes.map((code) => ({ code })) })

const make = (promotions: Promotion[], shippedCodes: string[], pickupCodes: string[], recorded: string[] | null = pickupCodes) => {
  const carts: Record<string, any> = {
    cart_s: { id: "cart_s", email: "a@example.com", customer_id: "cus_1", metadata: {}, items: [line(...shippedCodes)] },
    cart_p: {
      id: "cart_p",
      metadata: { parent: "cart_s", ...(recorded ? { [PICKUP_CODES_KEY]: recorded } : {}) },
      items: [line(...pickupCodes)],
    },
  }
  const by = (code: string) => promotions.find((p) => p.code === code)!
  const calls: string[] = []
  const readded: any[] = []
  const hooks: { afterRevert?: () => void } = {}
  const module = {
    listPromotions: async ({ code }: { code: string[] }) => code.map(by),
    revertUsage: async (actions: any[], context: any) => {
      calls.push(`revert ${actions.map((a) => `${a.code}:${a.amount}`).join(",")} ${context.customer_email}`)
      for (const a of actions) by(a.code).used = Math.max(0, by(a.code).used - 1)
      hooks.afterRevert?.()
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
  const readd = (input: any) => {
    readded.push(input)
    const allowed = input.promo_codes.filter(
      (code: string) => !by(code).expired && (by(code).limit === null || by(code).used < by(code).limit!)
    )
    carts[input.cart_id].items = [line(...allowed)]
  }
  const container: any = {
    resolve: (key: string) => {
      if (key === "query") return { graph: async ({ filters }: any) => ({ data: [structuredClone(carts[filters.id])] }) }
      if (key === "cart") {
        return { updateCarts: async (rows: any[]) => rows.forEach((row) => Object.assign(carts[row.id], row)) }
      }
      if (key === "logger") return { warn: (message: string) => calls.push(`warn ${message}`) }
      if (key === "promotion") return module
      if (key === "readd") return readd
      throw new Error(`unexpected ${key}`)
    },
  }
  return { container, carts, calls, readded, hooks, by }
}

const release = (shop: ReturnType<typeof make>, sharedPayment = false) =>
  releaseSharedCodeUses(shop.container, "cart_s", "cart_p", sharedPayment)

describe("recordPickupCodes", () => {
  it("writes the codes that discount the pickup cart, keeping the rest of its metadata", async () => {
    const shop = make([], [], ["TIZ", "TIZ", "MASIK"], null)

    await recordPickupCodes(shop.container, "cart_p")

    expect(shop.carts.cart_p.metadata).toEqual({ parent: "cart_s", [PICKUP_CODES_KEY]: ["TIZ", "MASIK"] })
  })
})

describe("releaseSharedCodeUses", () => {
  it("gives back the single use the shipped order took, and leaves a discount that is still there", async () => {
    const shop = make([{ code: "TIZ", limit: 1, used: 1 }], ["TIZ"], ["TIZ"])

    await release(shop)

    expect(shop.by("TIZ").used).toBe(0)
    expect(shop.readded).toEqual([])
    expect(shop.calls).toEqual(["revert TIZ:0 a@example.com"])
    expect(shop.carts.cart_p.metadata[RELEASED_USES_KEY]).toEqual(["TIZ"])
  })

  it("takes the use again when there is no pickup order, and clears the mark", async () => {
    const shop = make([{ code: "TIZ", limit: 1, used: 1 }], ["TIZ"], ["TIZ"])

    const uses = await release(shop)
    await uses.takeBack()

    expect(shop.by("TIZ").used).toBe(1)
    expect(shop.carts.cart_p.metadata[RELEASED_USES_KEY]).toEqual([])
  })

  it("does not fail when the mark cannot be written or cleared, and says so", async () => {
    const shop = make([{ code: "TIZ", limit: 1, used: 1 }], ["TIZ"], ["TIZ"])
    const uses = await release(shop)
    const broken = { updateCarts: async () => Promise.reject(new Error("connection lost")) }
    const resolve = shop.container.resolve
    shop.container.resolve = (key: string) => (key === "cart" ? broken : resolve(key))

    await expect(uses.takeBack()).resolves.toBeUndefined()

    expect(shop.by("TIZ").used).toBe(1)
    expect(shop.calls.filter((call) => call.startsWith("warn"))).toEqual([expect.stringContaining("stayed on pickup cart cart_p")])
  })

  it("counts the use again at once when the given back use cannot be marked", async () => {
    const shop = make([{ code: "TIZ", limit: 1, used: 1 }], ["TIZ"], ["TIZ"])
    const resolve = shop.container.resolve
    const broken = { updateCarts: async () => Promise.reject(new Error("connection lost")) }
    shop.container.resolve = (key: string) => (key === "cart" ? broken : resolve(key))

    await expect(release(shop)).rejects.toThrow("connection lost")

    expect(shop.by("TIZ").used).toBe(1)
  })

  // barracuda 82378/1
  it("makes no dearer order when another customer takes the use in between, and finishes on the next attempt", async () => {
    // an earlier re-pricing already dropped the code
    const shop = make([{ code: "TIZ", limit: 1, used: 1 }], ["TIZ"], [], ["TIZ"])
    shop.hooks.afterRevert = () => {
      shop.by("TIZ").used = 1
    }

    await expect(release(shop)).rejects.toThrow("no pickup order is made at a higher price")
    expect(shop.carts.cart_p.metadata[RELEASED_USES_KEY]).toEqual([])

    shop.hooks.afterRevert = undefined
    const uses = await release(shop)
    await expect(uses.assertDiscounted()).resolves.toBeUndefined()
    expect(shop.carts.cart_p.items).toEqual([line("TIZ")])
  })

  it("makes no dearer order when the code has run out between the two halves", async () => {
    const shop = make([{ code: "LEJART", limit: null, used: 3, expired: true }], ["LEJART"], [], ["LEJART"])

    await expect(release(shop)).rejects.toThrow("LEJART no longer discounts")
    expect(shop.calls).toEqual([])
  })

  it("stops before completing when the payment step dropped the discount", async () => {
    const shop = make([{ code: "TIZ", limit: 1, used: 1 }], ["TIZ"], ["TIZ"])
    const uses = await release(shop)

    shop.carts.cart_p.items = [line()]

    await expect(uses.assertDiscounted()).rejects.toThrow("TIZ no longer discounts")
  })

  // barracuda 82378/2: the process stopped after the give-back
  it("does not give a use back twice after a stopped attempt, and exactly one counts in the end", async () => {
    const shop = make([{ code: "SZAZ", limit: 100, used: 50 }], ["SZAZ"], ["SZAZ"])
    await release(shop)
    expect(shop.by("SZAZ").used).toBe(49)

    const again = await release(shop)
    expect(shop.by("SZAZ").used).toBe(49)

    // the next attempt fails too: the one given back is still taken again
    await again.takeBack()
    expect(shop.by("SZAZ").used).toBe(50)
  })

  // barracuda 82378/3
  it("refreshes a shop payment with the total when it re-adds a code, never a shared card payment", async () => {
    for (const [shared, refresh] of [
      [false, true],
      [true, false],
    ] as const) {
      const shop = make([{ code: "TIZ", limit: 1, used: 1 }], ["TIZ"], [], ["TIZ"])

      await release(shop, shared)

      expect(shop.readded).toEqual([
        { cart_id: "cart_p", promo_codes: ["TIZ"], action: "add", force_refresh_payment_collection: refresh },
      ])
    }
  })

  it("gives back nothing the shipped order did not use, a code that did not discount the pickup cart, or one without a count", async () => {
    const shop = make(
      [
        { code: "NEM", limit: 1, used: 1 },
        { code: "FIX", limit: 1, used: 1 },
        { code: "SZABAD", limit: null, used: 7 },
      ],
      ["FIX", "SZABAD"],
      ["NEM", "SZABAD"]
    )

    await release(shop)

    expect(shop.calls).toEqual([])
    expect([shop.by("NEM").used, shop.by("FIX").used, shop.by("SZABAD").used]).toEqual([1, 1, 7])
  })

  it("gives back a code whose campaign budget counts uses, not one with a spend budget only", async () => {
    const shop = make(
      [
        { code: "SZEMELYES", limit: null, used: 1, campaign: { budget: { type: "use_by_attribute" } } },
        { code: "KERET", limit: null, used: 4000, campaign: { budget: { type: "spend" } } },
      ],
      ["SZEMELYES", "KERET"],
      ["SZEMELYES", "KERET"]
    )

    await release(shop)

    expect(shop.calls).toEqual(["revert SZEMELYES:0 a@example.com"])
  })
})
