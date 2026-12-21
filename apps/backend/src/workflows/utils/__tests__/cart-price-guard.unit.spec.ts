import {
  CART_PRICE_CHANGED_CODE,
  changedPriceLines,
  refreshCartPrices,
  totalChanged,
  type CartPriceDeps,
  type CartPriceState,
  type PricedLine,
} from "../cart-price-guard"

/**
 * THE CART'S PRICES AT THE MOMENT OF PLACING (card ae3b5c4d, acrobot 77449: the three cases). What must fail: an expired sale charged at
 * its old price (the order is not stopped); a sale that started after the cart was made charged at the higher price (not stopped);
 * a cart whose prices did not move refused (every order would stop); a refusal that carries no code (the storefront could not say
 * what happened); the refresh not run (the comparison would be between two reads of the same stale line).
 */
const line = (unit_price: number, quantity = 1, id = "cali_1"): PricedLine => ({ id, unit_price, quantity })

/** A cart that reads `before` until the refresh runs, and `after` from then on. The total follows the line (price x quantity) unless given. */
const stateOf = (lines: PricedLine[], total?: number): CartPriceState => ({
  lines,
  total: total ?? lines.reduce((sum, l) => sum + (l.unit_price ?? 0) * (l.quantity ?? 0), 0) + 3500,
})
const cartWith = (before: CartPriceState | PricedLine[], after: CartPriceState | PricedLine[]) => {
  let refreshed = 0
  const norm = (x: CartPriceState | PricedLine[]) => (Array.isArray(x) ? stateOf(x) : x)
  const deps: CartPriceDeps = {
    read: async () => (refreshed ? norm(after) : norm(before)),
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
      read: async () => {
        order.push("read")
        return stateOf([line(5100)])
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
      read: async () => stateOf([line(5100)]),
      refresh: async () => {
        throw new Error("pricing down")
      },
    }
    await expect(refreshCartPrices(deps, "cart_1")).rejects.toThrow("pricing down")
  })

  /*
    A PROMOCIO, A KUPON ES A SZALLITASI DIJ IS A KOSAR UTOLSO FRISSITESENEK ALLAPOTA (barracuda 77476, acrobot 77477): a sorok ara nem valtozik,
    az OSSZEG igen. MI PIROSIT: ha a megallas csak a sorok arara nezne.
  */
  it("a delivery fee that changed (a free-delivery threshold) stops it although no line price moved", async () => {
    const lines = [line(30000)]
    const { deps } = cartWith(stateOf(lines, 30000), stateOf(lines, 31150))
    const error = await refreshCartPrices(deps, "cart_1").catch((e: Error) => e)
    expect((error as Error).message).toContain(CART_PRICE_CHANGED_CODE)
    expect((error as Error).message).toMatch(/Total: 30000 -> 31150/)
    expect((error as Error).message).toMatch(/Lines: -/)
  })

  it("an expired coupon or promotion (the total rises, the lines stay) stops it", async () => {
    const lines = [line(5100)]
    const { deps } = cartWith(stateOf(lines, 7600), stateOf(lines, 8600))
    await expect(refreshCartPrices(deps, "cart_1")).rejects.toThrow(CART_PRICE_CHANGED_CODE)
  })

  it("a promotion that started (the total falls) stops it the same way", async () => {
    const lines = [line(5100)]
    const { deps } = cartWith(stateOf(lines, 8600), stateOf(lines, 7600))
    await expect(refreshCartPrices(deps, "cart_1")).rejects.toThrow(CART_PRICE_CHANGED_CODE)
  })

  it("an equal total passes, and a rounding fraction is not a change", async () => {
    const lines = [line(5100)]
    const same = cartWith(stateOf(lines, 8600), stateOf(lines, 8600))
    await expect(refreshCartPrices(same.deps, "cart_1")).resolves.toBeUndefined()
    expect(totalChanged(8600, 8600.001)).toBe(false)
    expect(totalChanged(8600, 8601)).toBe(true)
  })

  /*
    A TOTAL, AMI NEM OLVASHATO, NEM EGYEZES (barracuda 77489): ha a query.graph a kosar `total` mezojet nem szamolna ki, mindket olvasas null,
    es az orzo minden kosarat CSENDBEN atengedne. MI PIROSIT: ha a ket null egyezonek szamit, ha az egyik oldali null atmegy, ha a hiba nem
    allitja meg a leadast, vagy ha a hiba a vevonek "megvaltozott az ar" kodot kapna (nem az: ez nem arvaltozas).
  */
  it("two unreadable totals do NOT pass as equal: the placement stops with its own error, not the price code", async () => {
    const lines = [line(5100)]
    const both = cartWith({ lines, total: null }, { lines, total: null })
    const error = await refreshCartPrices(both.deps, "cart_1").catch((e: Error) => e)
    expect((error as Error).message).toMatch(/could not be read/)
    expect((error as Error).message).not.toContain(CART_PRICE_CHANGED_CODE)
  })

  it("one unreadable total stops it the same way, before or after the refresh", async () => {
    const lines = [line(5100)]
    for (const [b, a] of [[8600, null], [null, 8600]] as const) {
      const one = cartWith({ lines, total: b }, { lines, total: a })
      await expect(refreshCartPrices(one.deps, "cart_1")).rejects.toThrow(/could not be read/)
    }
    expect(totalChanged(null, null)).toBe(true)
  })
})
