import { GET } from "../route"
import { StoreGetShippingLinesParams } from "../validators"

/**
 * A ROUTE KET DOLGOT ALLIT: a dij es a hatar a kassza beallitasabol jon, a termekoldal UGYANAZON fuggvenyevel (nincs masolt szam); es a kosar-osztaly szerint szur (egy csak-bolti kosarnak nincs szallitasi sora, a
 * nehez kosarnak nincs ingyenes hatara). A validator csak az ismert osztalyokat engedi.
 */
const beallitasok = jest.fn()
jest.mock("../../../../modules/commerce-settings/accessor", () => ({
  getShippingPricingSettings: (...a: unknown[]) => beallitasok(...a),
}))

const keres = (shipping_class: string) => {
  const req = {
    validatedQuery: { shipping_class },
    scope: { resolve: () => ({}) },
  }
  const res = { json: jest.fn() }
  return { req, res }
}

describe("GET /store/shipping-lines", () => {
  beforeEach(() => {
    beallitasok.mockReset()
    beallitasok.mockResolvedValue({
      shipping_gls_normal_huf: 111,
      shipping_gls_heavy_huf: 222,
      shipping_foxpost_huf: 333,
      free_shipping_threshold_gls_huf: 4444,
      free_shipping_threshold_foxpost_huf: 5555,
      shipping_mpl_home_huf: null,
      shipping_mpl_postapont_huf: null,
      shipping_mpl_locker_huf: null,
      free_shipping_threshold_mpl_huf: null,
    })
  })

  it("answers the fees and thresholds of the settings for a normal class, per role", async () => {
    const { req, res } = keres("NORMAL")
    await GET(req as never, res as never)
    const body = res.json.mock.calls[0][0] as {
      shipping_class: string
      lines: { role: string; amount_huf: number; free_from_huf: number | null }[]
    }
    expect(body.shipping_class).toBe("NORMAL")
    const gls = body.lines.find((l) => l.role === "GLS_NORMAL")
    const fox = body.lines.find((l) => l.role === "FOXPOST")
    expect(gls).toEqual({ role: "GLS_NORMAL", amount_huf: 111, free_from_huf: 4444 })
    expect(fox).toEqual({ role: "FOXPOST", amount_huf: 333, free_from_huf: 5555 })
  })

  it("a pickup-only class has no delivery line, a heavy one is never free", async () => {
    const pickup = keres("PICKUP_ONLY")
    await GET(pickup.req as never, pickup.res as never)
    expect(pickup.res.json.mock.calls[0][0].lines).toEqual([])
    const heavy = keres("HEAVY")
    await GET(heavy.req as never, heavy.res as never)
    const lines = heavy.res.json.mock.calls[0][0].lines as { free_from_huf: number | null }[]
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.every((l) => l.free_from_huf === null)).toBe(true)
  })
})

describe("the request schema", () => {
  it("takes only a known class, and nothing else", () => {
    expect(StoreGetShippingLinesParams.safeParse({ shipping_class: "NORMAL" }).success).toBe(true)
    expect(StoreGetShippingLinesParams.safeParse({ shipping_class: "EVERYTHING" }).success).toBe(false)
    expect(StoreGetShippingLinesParams.safeParse({}).success).toBe(false)
    expect(StoreGetShippingLinesParams.safeParse({ shipping_class: "NORMAL", x: 1 }).success).toBe(false)
  })
})
