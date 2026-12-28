import { resolveShippingOptionRoleBindings } from "../../../../workflows/utils/shipping-option-roles"
import { GET } from "../route"
import { StoreGetShippingLinesParams } from "../validators"

/**
 * A ROUTE KET DOLGOT ALLIT: a dij es a hatar a kassza beallitasabol jon, a termekoldal UGYANAZON fuggvenyevel (nincs masolt szam); es a kosar-osztaly szerint szur (egy csak-bolti kosarnak nincs szallitasi sora, a
 * nehez kosarnak nincs ingyenes hatara). A validator csak az ismert osztalyokat engedi.
 */
const beallitasok = jest.fn()
const feloldo = jest.fn()
const utanvet = jest.fn()
const szabalyok = jest.fn()
jest.mock("../../../../workflows/utils/shipping-payment-rules", () => ({
  loadShippingRolePayments: async (...a: unknown[]) => szabalyok(...a),
}))
jest.mock("../../../../modules/commerce-settings/accessor", () => ({
  getShippingPricingSettings: (...a: unknown[]) => beallitasok(...a),
  getCommerceSettingValue: (...a: unknown[]) => utanvet(...a),
}))
jest.mock("../../../../workflows/utils/resolve-cart-shipping-class", () => ({
  resolveCartShippingClass: (...a: unknown[]) => feloldo(...a),
}))

/** The shop's options in the database: every bound one, those in `kikapcsolt` switched off in the Admin (their rule says "false"). */
let kikapcsolt: string[] = []
const opciok = (filters: { id: string[] }) =>
  filters.id.map((id) => ({
    id,
    rules: [{ attribute: "enabled_in_store", operator: "eq", value: kikapcsolt.includes(id) ? "false" : "true" }],
  }))
const optionId = (env: string) => resolveShippingOptionRoleBindings().find((b) => b.env === env)!.id
afterEach(() => {
  kikapcsolt = []
})

const keres = (shipping_class: string) => {
  const req = {
    validatedQuery: { shipping_class },
    scope: { resolve: () => ({ graph: async ({ filters }: { filters: { id: string[] } }) => ({ data: opciok(filters) }) }) },
  }
  const res = { json: jest.fn() }
  return { req, res }
}

type Sor = {
  id: string
  unit_price: number
  quantity: number
  is_tax_inclusive: boolean | null
  metadata?: Record<string, unknown> | null
}
const sor = (id: string, ar: number, db = 1, extra: Partial<Sor> = {}): Sor => ({
  id,
  unit_price: ar,
  quantity: db,
  is_tax_inclusive: true,
  ...extra,
})
const kosarKeres = (cart: { items: Sor[] } | null) => {
  const graph = jest.fn(async ({ entity, filters }: { entity: string; filters: { id: string[] } }) => ({
    data: entity === "shipping_option" ? opciok(filters) : cart ? [{ id: "cart_1", ...cart }] : [],
  }))
  const req = {
    validatedQuery: { shipping_class: "NORMAL", cart_id: "cart_1" },
    scope: { resolve: (kulcs: string) => (kulcs === "query" ? { graph } : {}) },
  }
  const res = { json: jest.fn() }
  return { req, res, graph }
}

describe("GET /store/shipping-lines", () => {
  beforeEach(() => {
    utanvet.mockReset()
    utanvet.mockResolvedValue(450)
    beallitasok.mockReset()
    feloldo.mockReset()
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

/**
 * A KOSAR ARUOSSZEGE (barracuda 71790): a sav UGYANAZT a szamot hasonlitja a hatarhoz, mint a penztar. MI PIROSIT: ha az utanvet-dij (fee sor) beleszamolodna; ha a kulon bolti atvetelre valo sor beleszamolodna; ha az adoval nem
 * novelt (netto) ar csendben osszeadodna; ha a kosar nelkuli hivas szamot adna; ha ismeretlen kosar ures valaszt adna.
 */
describe("GET /store/shipping-lines with a cart", () => {
  beforeEach(() => {
    utanvet.mockReset()
    utanvet.mockResolvedValue(450)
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
    feloldo.mockReset()
    feloldo.mockResolvedValue({ shipping_class: "NORMAL", shipping_class_source: null, split_line_ids: [] })
  })

  it("the goods total is the checkout's own: unit price times quantity, gross, no cart means no number", async () => {
    const { req, res } = kosarKeres({ items: [sor("a", 12500, 2), sor("b", 990)] })
    await GET(req as never, res as never)
    expect(res.json.mock.calls[0][0].goods_total_huf).toBe(25990)
    const nincs = keres("NORMAL")
    await GET(nincs.req as never, nincs.res as never)
    expect("goods_total_huf" in nincs.res.json.mock.calls[0][0]).toBe(false)
  })

  it("a fee line (the cash-on-delivery fee) does not count: over the threshold with it, under without it", async () => {
    const fee = sor("fee", 600, 1, { metadata: { acropora_line_item_kind: "fee" } })
    const { req, res } = kosarKeres({ items: [sor("a", 5200), fee] })
    await GET(req as never, res as never)
    // 5 200 + 600 = 5 800 would be over the 5 555 Foxpost threshold; the goods are 5 200
    expect(res.json.mock.calls[0][0].goods_total_huf).toBe(5200)
  })

  it("the lines split off into the pickup order do not count (the courier price counts the courier lines only)", async () => {
    feloldo.mockResolvedValue({ shipping_class: "NORMAL", shipping_class_source: null, split_line_ids: ["b"] })
    const { req, res } = kosarKeres({ items: [sor("a", 3000), sor("b", 9000)] })
    await GET(req as never, res as never)
    expect(res.json.mock.calls[0][0].goods_total_huf).toBe(3000)
  })

  it("a line priced without tax makes the total null, never a wrong number", async () => {
    const { req, res } = kosarKeres({ items: [sor("a", 3000, 1, { is_tax_inclusive: false })] })
    await GET(req as never, res as never)
    expect(res.json.mock.calls[0][0].goods_total_huf).toBeNull()
  })

  it("an unknown cart is not found, not an empty answer", async () => {
    const { req, res } = kosarKeres(null)
    await expect(GET(req as never, res as never)).rejects.toThrow(/was not found/)
  })
})

/**
 * AZ UTANVET DIJA A VALASZBAN (a Fizetes oldal olvassa). MI PIROSIT: ha a dij nem a beallitas erteke lenne (kitalalt szam); ha a beallitas olvasasi hibaja a teljes valaszt elvinne a dij helyett (a dij `null`, a sorok maradnak); ha a kosarral
 * hivott alak nem hordozna a dijat.
 */
describe("GET /store/shipping-lines: the cash-on-delivery fee", () => {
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
    utanvet.mockReset()
    feloldo.mockReset()
    feloldo.mockResolvedValue({ shipping_class: "NORMAL", shipping_class_source: null, split_line_ids: [] })
  })

  it("carries the configured fee, with and without a cart", async () => {
    utanvet.mockResolvedValue(620)
    const nelkul = keres("NORMAL")
    await GET(nelkul.req as never, nelkul.res as never)
    expect(nelkul.res.json.mock.calls[0][0].cash_on_delivery_fee_huf).toBe(620)
    const kosarral = kosarKeres({ items: [sor("a", 3000)] })
    await GET(kosarral.req as never, kosarral.res as never)
    expect(kosarral.res.json.mock.calls[0][0].cash_on_delivery_fee_huf).toBe(620)
  })

  it("an unreadable setting is null and the lines stay", async () => {
    utanvet.mockRejectedValue(new Error("stored value invalid"))
    const { req, res } = keres("NORMAL")
    await GET(req as never, res as never)
    const body = res.json.mock.calls[0][0]
    expect(body.cash_on_delivery_fee_huf).toBeNull()
    expect(body.lines.length).toBeGreaterThan(0)
  })
})

/**
 * A FIZETESI MODOK A SZABALYTABLABOL (barracuda 71866). MI PIROSIT: ha a valasz nem a tabla MOSTANI soraibol jonne (egy begepelt lista); ha a tabla olvasasi hibaja a sorokat vagy a dijat is elvinne (`payment_roles` null, a tobbi marad); ha a kosarral
 * hivott alak nem hordozna.
 */
describe("GET /store/shipping-lines: the payment rules", () => {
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
    utanvet.mockReset()
    utanvet.mockResolvedValue(450)
    szabalyok.mockReset()
    feloldo.mockReset()
    feloldo.mockResolvedValue({ shipping_class: "NORMAL", shipping_class_source: null, split_line_ids: [] })
  })

  /*
    THE PROVIDER ENVIRONMENT (acrobot 77613): the page names a role only where a provider stands for it, the same map the checkout resolves with. These tests set it, and put the real environment back.
  */
  const PP = ["ACROPORA_PP_ONLINE_CARD", "ACROPORA_PP_COD", "ACROPORA_PP_PAY_AT_STORE", "ACROPORA_PP_BANK_TRANSFER"]
  const eredeti: Record<string, string | undefined> = {}
  beforeEach(() => {
    for (const k of PP) eredeti[k] = process.env[k]
    process.env.ACROPORA_PP_ONLINE_CARD = "pp_stripe_stripe"
    process.env.ACROPORA_PP_COD = "pp_acropora_cod"
    process.env.ACROPORA_PP_PAY_AT_STORE = "pp_system_default"
    process.env.ACROPORA_PP_BANK_TRANSFER = "pp_acropora_transfer"
  })
  afterEach(() => {
    for (const k of PP) {
      if (eredeti[k] === undefined) delete process.env[k]
      else process.env[k] = eredeti[k]
    }
  })

  it("names only the roles a provider stands for: a role of the table without a provider is not on the page", async () => {
    szabalyok.mockResolvedValue({
      PICKUP: ["ONLINE_CARD", "PAY_AT_STORE", "BANK_TRANSFER"],
      GLS_NORMAL: ["ONLINE_CARD", "COD"],
      FOXPOST: ["COD"],
    })
    delete process.env.ACROPORA_PP_COD
    delete process.env.ACROPORA_PP_BANK_TRANSFER
    const { req, res } = keres("NORMAL")
    await GET(req as never, res as never)
    expect(res.json.mock.calls[0][0].payment_roles).toEqual({
      PICKUP: ["ONLINE_CARD", "PAY_AT_STORE"],
      GLS_NORMAL: ["ONLINE_CARD"],
      FOXPOST: [],
    })
    // with a cart the same answer
    const kosarral = kosarKeres({ items: [sor("a", 3000)] })
    await GET(kosarral.req as never, kosarral.res as never)
    expect(kosarral.res.json.mock.calls[0][0].payment_roles).toEqual({
      PICKUP: ["ONLINE_CARD", "PAY_AT_STORE"],
      GLS_NORMAL: ["ONLINE_CARD"],
      FOXPOST: [],
    })
  })

  it("says whether the checkout offers card to a mixed cart: only for Stripe with the switch on, with and without a cart", async () => {
    szabalyok.mockResolvedValue({ PICKUP: ["ONLINE_CARD"] })
    const eredetiKapcsolo = process.env.ACROPORA_STRIPE_MIXED_CART
    try {
      for (const [kapcsolo, vart] of [["true", true], [undefined, false], ["false", false]] as const) {
        if (kapcsolo === undefined) delete process.env.ACROPORA_STRIPE_MIXED_CART
        else process.env.ACROPORA_STRIPE_MIXED_CART = kapcsolo
        const nelkul = keres("NORMAL")
        await GET(nelkul.req as never, nelkul.res as never)
        expect(nelkul.res.json.mock.calls[0][0].mixed_cart_card).toBe(vart)
        const kosarral = kosarKeres({ items: [sor("a", 3000)] })
        await GET(kosarral.req as never, kosarral.res as never)
        expect(kosarral.res.json.mock.calls[0][0].mixed_cart_card).toBe(vart)
      }
    } finally {
      if (eredetiKapcsolo === undefined) delete process.env.ACROPORA_STRIPE_MIXED_CART
      else process.env.ACROPORA_STRIPE_MIXED_CART = eredetiKapcsolo
    }
  })

  it("an installation with no provider mapped at all names no method (empty lists, not the table's lists)", async () => {
    szabalyok.mockResolvedValue({ PICKUP: ["ONLINE_CARD", "PAY_AT_STORE"] })
    for (const k of PP) delete process.env[k]
    const { req, res } = keres("NORMAL")
    await GET(req as never, res as never)
    expect(res.json.mock.calls[0][0].payment_roles).toEqual({ PICKUP: [] })
  })

  it("carries the table's current rows, with and without a cart", async () => {
    const tabla = { PICKUP: ["ONLINE_CARD", "PAY_AT_STORE"], GLS_NORMAL: ["ONLINE_CARD"] }
    szabalyok.mockResolvedValue(tabla)
    const nelkul = keres("NORMAL")
    await GET(nelkul.req as never, nelkul.res as never)
    expect(nelkul.res.json.mock.calls[0][0].payment_roles).toEqual(tabla)
    const kosarral = kosarKeres({ items: [sor("a", 3000)] })
    await GET(kosarral.req as never, kosarral.res as never)
    expect(kosarral.res.json.mock.calls[0][0].payment_roles).toEqual(tabla)
  })

  it("an unreadable table is null and the lines and the fee stay", async () => {
    szabalyok.mockRejectedValue(new Error("db"))
    const { req, res } = keres("NORMAL")
    await GET(req as never, res as never)
    const body = res.json.mock.calls[0][0]
    expect(body.payment_roles).toBeNull()
    expect(body.lines.length).toBeGreaterThan(0)
    expect(body.cash_on_delivery_fee_huf).toBe(450)
  })
})

/**
 * A CARRIER SWITCHED OFF IN THE ADMIN. The pages outside the checkout name the carriers from this answer. WHAT TURNS THIS RED: a switched-off Foxpost still among the
 * lines or the modes; the GLS line lost while one of its two options is still offered; the switch hiding something on a cart's answer only, or only without a cart.
 */
describe("GET /store/shipping-lines: what the shop offers", () => {
  beforeEach(() => {
    utanvet.mockResolvedValue(450)
    szabalyok.mockResolvedValue({})
    feloldo.mockResolvedValue({ shipping_class: "NORMAL", shipping_class_source: null, split_line_ids: [] })
    beallitasok.mockResolvedValue({
      shipping_gls_normal_huf: 111,
      shipping_gls_heavy_huf: 222,
      shipping_foxpost_huf: 333,
      free_shipping_threshold_gls_huf: 4444,
      free_shipping_threshold_foxpost_huf: 5555,
    })
  })

  const valasz = async (kosarral: boolean) => {
    const { req, res } = kosarral ? kosarKeres({ items: [sor("a", 3000)] }) : keres("NORMAL")
    await GET(req as never, res as never)
    const body = res.json.mock.calls[0][0] as { lines: { role: string }[]; offered_modes: string[] }
    return { roles: body.lines.map((l) => l.role).sort(), modes: [...body.offered_modes].sort() }
  }
  const MIND = ["FOXPOST", "GLS_HEAVY_HOME", "GLS_HEAVY_POINT", "GLS_HOME", "GLS_POINT", "PICKUP"]

  it.each([false, true])("everything switched on: every bound option (with a cart: %s)", async (kosarral) => {
    expect(await valasz(kosarral)).toEqual({ roles: ["FOXPOST", "GLS_NORMAL"], modes: MIND })
  })

  it.each([false, true])("a switched-off Foxpost is in neither list (with a cart: %s)", async (kosarral) => {
    kikapcsolt = [optionId("ACROPORA_SO_FOXPOST")]
    expect(await valasz(kosarral)).toEqual({ roles: ["GLS_NORMAL"], modes: MIND.filter((m) => m !== "FOXPOST") })
  })

  it("the GLS line stays while the courier or the point is offered, and goes with the second one", async () => {
    kikapcsolt = [optionId("ACROPORA_SO_GLS_POINT")]
    expect(await valasz(false)).toEqual({ roles: ["FOXPOST", "GLS_NORMAL"], modes: MIND.filter((m) => m !== "GLS_POINT") })
    kikapcsolt.push(optionId("ACROPORA_SO_GLS_HOME"))
    expect((await valasz(false)).roles).toEqual(["FOXPOST"])
  })
})

describe("the request schema", () => {
  it("takes only a known class, and nothing else", () => {
    expect(StoreGetShippingLinesParams.safeParse({ shipping_class: "NORMAL" }).success).toBe(true)
    expect(StoreGetShippingLinesParams.safeParse({ shipping_class: "EVERYTHING" }).success).toBe(false)
    expect(StoreGetShippingLinesParams.safeParse({ shipping_class: "NORMAL", cart_id: "cart_1" }).success).toBe(true)
    expect(StoreGetShippingLinesParams.safeParse({ shipping_class: "NORMAL", cart_id: "" }).success).toBe(false)
    expect(StoreGetShippingLinesParams.safeParse({}).success).toBe(false)
    expect(StoreGetShippingLinesParams.safeParse({ shipping_class: "NORMAL", x: 1 }).success).toBe(false)
  })
})
