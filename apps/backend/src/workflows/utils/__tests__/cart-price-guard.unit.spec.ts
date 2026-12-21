import {
  CART_PRICE_CHANGED_CODE,
  changedPriceLines,
  refreshCartPrices,
  type CartPriceDeps,
  type PricedLine,
} from "../cart-price-guard"

/**
 * THE CART'S PRICES AT THE MOMENT OF PLACING (card ae3b5c4d, acrobot 77449: the three cases). What must fail: an expired sale charged at
 * its old price (the order is not stopped); a sale that started after the cart was made charged at the higher price (not stopped);
 * a cart whose prices did not move refused (every order would stop); a refusal that carries no code (the storefront could not say
 * what happened); the refresh not run (the comparison would be between two reads of the same stale line).
 */
const line = (unit_price: number, quantity = 1, id = "cali_1"): PricedLine => ({ id, unit_price, quantity })

/** A cart whose lines read `before` until the refresh runs, and `after` from then on. */
const cartWith = (before: PricedLine[], after: PricedLine[]) => {
  let refreshed = 0
  const deps: CartPriceDeps = {
    readLines: async () => (refreshed ? after : before),
    refresh: async () => {
      refreshed += 1
    },
  }
  return { deps, refreshed: () => refreshed }
}

describe("changedPriceLines", () => {
  it("lists the lines whose price or quantity moved, a line that appeared or vanished, and nothing for equal reads", () => {
    expect(changedPriceLines([line(3000)], [line(3000)])).toEqual([])
    expect(changedPriceLines([line(3000)], [line(5100)])).toEqual(["cali_1"])
    expect(changedPriceLines([line(3000)], [line(3000, 2)])).toEqual(["cali_1"])
    expect(changedPriceLines([line(3000)], [])).toEqual(["cali_1"])
    expect(changedPriceLines([], [line(3000, 1, "cali_2")])).toEqual(["cali_2"])
    expect(changedPriceLines([line(1, 1, "a"), line(2, 1, "b")], [line(1, 1, "a"), line(9, 1, "b")])).toEqual(["b"])
  })
})

describe("refreshCartPrices", () => {
  it("1. an EXPIRED sale (the line held 3 000, the list price is 5 100 again) stops the order with the code", async () => {
    const { deps } = cartWith([line(3000)], [line(5100)])
    await expect(refreshCartPrices(deps, "cart_1")).rejects.toThrow(CART_PRICE_CHANGED_CODE)
  })

  it("2. a sale that STARTED after the cart was made (the line held 5 100, the price is 3 000 now) stops it the same way", async () => {
    const { deps } = cartWith([line(5100)], [line(3000)])
    await expect(refreshCartPrices(deps, "cart_1")).rejects.toThrow(CART_PRICE_CHANGED_CODE)
  })

  it("3. UNCHANGED prices pass, and the refresh ran once", async () => {
    const { deps, refreshed } = cartWith([line(5100)], [line(5100)])
    await expect(refreshCartPrices(deps, "cart_1")).resolves.toBeUndefined()
    expect(refreshed()).toBe(1)
  })

  it("the refresh runs BEFORE the second read (a stale line is compared with a fresh one, not with itself)", async () => {
    const order: string[] = []
    const deps: CartPriceDeps = {
      readLines: async () => {
        order.push("read")
        return [line(5100)]
      },
      refresh: async () => {
        order.push("refresh")
      },
    }
    await refreshCartPrices(deps, "cart_1")
    expect(order).toEqual(["read", "refresh", "read"])
  })

  it("the refusal names the lines and says nothing was charged", async () => {
    const { deps } = cartWith([line(3000, 1, "cali_7")], [line(5100, 1, "cali_7")])
    const error = await refreshCartPrices(deps, "cart_1").catch((e: Error) => e)
    expect((error as Error).message).toMatch(/cali_7/)
    expect((error as Error).message).toMatch(/nothing was charged/)
  })

  it("a failing refresh fails the placement (a price that could not be checked is not waved through)", async () => {
    const deps: CartPriceDeps = {
      readLines: async () => [line(5100)],
      refresh: async () => {
        throw new Error("pricing down")
      },
    }
    await expect(refreshCartPrices(deps, "cart_1")).rejects.toThrow("pricing down")
  })
})
