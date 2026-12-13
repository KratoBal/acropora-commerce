import { GET } from "../route"

/**
 * A ROUTE HARMAT ALLIT: a termek BESOROLASA ugyanazzal a kosar-feloldoval keszul, egy szintetikus sorral (nem masolt szabaly); a dij
 * a kassza beallitasabol jon (a valaszban a beallitas szamai, nem fix ertekek); es termek vagy valtozat nelkul NEM ures valaszt ad,
 * hanem hibat (egy ures sor ugyanugy nezne ki, mint az "ingyenes").
 */
const feloldo = jest.fn()
const beallitasok = jest.fn()

jest.mock("../../../../workflows/utils/resolve-cart-shipping-class", () => ({
  resolveCartShippingClass: (...a: unknown[]) => feloldo(...a),
}))
jest.mock("../../../../modules/commerce-settings/accessor", () => ({
  getShippingPricingSettings: (...a: unknown[]) => beallitasok(...a),
}))

const keres = (variants: unknown[]) => {
  const graph = jest.fn().mockResolvedValue({ data: variants })
  const req = {
    validatedQuery: { product_id: "prod_1" },
    scope: { resolve: (kulcs: string) => (kulcs === "query" ? { graph } : {}) },
  }
  const res = { json: jest.fn() }
  return { req, res, graph }
}

describe("GET /store/product-shipping", () => {
  beforeEach(() => {
    feloldo.mockReset()
    beallitasok.mockReset()
    feloldo.mockResolvedValue({ shipping_class: "NORMAL", shipping_class_source: null, split_line_ids: [] })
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

  it("classes the product by the cart resolver with one synthetic shippable line", async () => {
    const { req, res } = keres([{ id: "variant_1" }])
    await GET(req as never, res as never)
    expect(feloldo.mock.calls[0][0]).toEqual({
      items: [{ variant_id: "variant_1", requires_shipping: true }],
    })
  })

  it("answers with the class and the fees of the settings, not fixed numbers", async () => {
    const { req, res } = keres([{ id: "variant_1" }])
    await GET(req as never, res as never)
    const valasz = res.json.mock.calls[0][0]
    expect(valasz.shipping_class).toBe("NORMAL")
    const gls = valasz.lines.find((l: { role: string }) => l.role === "GLS_NORMAL")
    const fox = valasz.lines.find((l: { role: string }) => l.role === "FOXPOST")
    expect(gls).toEqual({ role: "GLS_NORMAL", amount_huf: 111, free_from_huf: 4444 })
    expect(fox).toEqual({ role: "FOXPOST", amount_huf: 333, free_from_huf: 5555 })
  })

  it("the lines follow the class the resolver returned (a heavy product gets the heavy carrier only)", async () => {
    feloldo.mockResolvedValue({ shipping_class: "HEAVY", shipping_class_source: "x", split_line_ids: [] })
    const { req, res } = keres([{ id: "variant_1" }])
    await GET(req as never, res as never)
    const valasz = res.json.mock.calls[0][0]
    expect(valasz.shipping_class).toBe("HEAVY")
    expect(valasz.lines).toEqual([{ role: "GLS_HEAVY", amount_huf: 222, free_from_huf: null }])
  })

  it("a pickup-only product has no lines", async () => {
    feloldo.mockResolvedValue({ shipping_class: "PICKUP_ONLY", shipping_class_source: "x", split_line_ids: [] })
    const { req, res } = keres([{ id: "variant_1" }])
    await GET(req as never, res as never)
    expect(res.json.mock.calls[0][0]).toEqual({ shipping_class: "PICKUP_ONLY", lines: [] })
  })

  it("a product without a variant is an error, not an empty answer", async () => {
    const { req, res } = keres([])
    await expect(GET(req as never, res as never)).rejects.toThrow(/no variant/)
    expect(res.json).not.toHaveBeenCalled()
    expect(feloldo).not.toHaveBeenCalled()
  })
})
