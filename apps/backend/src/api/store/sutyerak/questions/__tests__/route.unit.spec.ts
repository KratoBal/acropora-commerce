import { readFileSync } from "node:fs"
import { join } from "node:path"

import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { COMMERCE_SETTINGS_MODULE } from "../../../../../modules/commerce-settings"
import { signVisitor, SUTYERAK_HEADER } from "../../../../../workflows/utils/sutyerak/storefront-signature"
import * as contract from "../../../../../../../storefront/src/lib/sutyerak/szerzodes"
import middlewares from "../../../../middlewares"
import { GET } from "../../route"
import { POST } from "../route"
import { shopOffers } from "../../../../../workflows/utils/sutyerak/offers"
import { HISTORY_MAX, MESSAGE_MAX, HANDLE_MAX, QUESTION_MAX, StorePostSutyerakQuestion } from "../validators"

jest.mock("../../../../../workflows/utils/sutyerak/offers", () => ({ shopOffers: jest.fn() }))

/**
 * THE SHOP'S CHAT ON THE BACKEND (card 99a83bee), route and helpers together, the AI service and the database stood in for. WHAT TURNS THIS RED: a question asked of the
 * AI while the chat is off, or for a caller the storefront did not sign; a word of the customer's in a log line; a failed answer that costs a question; the AI told
 * something other than what the customer asked, or the name of the open product in the browser's words; a card for a product the shop does not show.
 */
const SECRET = "proba-titok"
const WORD = "ametisztkek"
const saved = { ...process.env }
const savedFetch = globalThis.fetch
let sent: { url: string; init: RequestInit; body: Record<string, unknown> }[]
let logged: string[]
let guest = 0
/** The statements and bindings sent to the database; `pgDown`: it refuses, with the customer's words in its message, as a real one does. */
let written: unknown[][] = []
let pgDown = false

beforeEach(() => {
  Object.assign(process.env, {
    STOREFRONT_REVALIDATE_SECRET: SECRET,
    ACROPORA_SUTYERAK_AI_URL: "http://ai.test/",
    ACROPORA_SUTYERAK_AI_TOKEN: "a-bolt-kulcsa",
  })
  sent = []
  logged = []
  written = []
  pgDown = false
  jest.mocked(shopOffers).mockReset().mockResolvedValue([])
  for (const level of ["log", "info", "warn", "error"] as const)
    jest.spyOn(console, level).mockImplementation((...args) => void logged.push(args.map(String).join(" ")))
  aiAnswers(async () => Response.json({ answer: "Az ára 29 990 Ft.", products: [{ name: "AMIN", skus: ["AMIN1000"] }], doseGuard: null }))
})
afterEach(() => {
  jest.restoreAllMocks()
  globalThis.fetch = savedFetch
  process.env = { ...saved }
})

const aiAnswers = (answer: () => Promise<Response>) => {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url, init, body: JSON.parse(String(init.body)) })
    return answer()
  }) as typeof fetch
}

const SETTINGS = { sutyerak_enabled: 1, shipping_gls_normal_huf: 3500, shipping_gls_heavy_huf: 4500, shipping_foxpost_huf: 1150 }
type Options = { settings?: Record<string, number>; customer?: string; visitor?: string; header?: string; variants?: unknown[] | "down"; products?: unknown[] | "down"; body?: object }

const scopeOf = ({ settings = SETTINGS, variants = [{ sku: "AMIN1000", product: { handle: "amin", status: "published" } }], products = [{ handle: "amin", title: "Fauna Marin AMIN" }] }: Options) => ({
  resolve: (key: string) => {
    if (key === COMMERCE_SETTINGS_MODULE)
      return {
        listCommerceSettings: async ({ key }: { key: string }) =>
          key in settings ? [{ key, value: String((settings as Record<string, number>)[key]) }] : [],
      }
    if (key === ContainerRegistrationKeys.PG_CONNECTION)
      return {
        raw: async (sql: string, bindings: unknown[]) => {
          written.push([sql, ...bindings])
          if (pgDown) throw new Error(`insert failed: ${WORD}`)
          return { rows: [{ id: "sutcon_1" }] }
        },
      }
    return {
      graph: async ({ entity, filters }: { entity: string; filters: { sku: string[]; handle: string[]; status?: string } }) => {
        if (entity === "product") {
          if (products === "down") throw new Error(`no database ${WORD}`)
          expect(filters.status).toBe("published")
          return { data: (products as { handle: string }[]).filter(({ handle }) => filters.handle.includes(handle)) }
        }
        if (variants === "down") throw new Error(`no database ${WORD}`)
        return { data: (variants as { sku: string }[]).filter(({ sku }) => filters.sku.includes(sku)) }
      },
    }
  },
})

const responseOf = () => {
  const res = { code: 200, body: undefined as unknown, setHeader: jest.fn(), status: (code: number) => ((res.code = code), res), json: (body: unknown) => void (res.body = body) }
  return res
}

const ask = async (options: Options = {}) => {
  const visitor = options.visitor ?? (++guest).toString(16).padStart(32, "0")
  const res = responseOf()
  await POST(
    {
      headers: { [SUTYERAK_HEADER]: options.header ?? signVisitor(SECRET, Math.floor(Date.now() / 1000), visitor, visitor) },
      auth_context: options.customer ? { actor_id: options.customer } : undefined,
      validatedBody: StorePostSutyerakQuestion.parse({ message: `Mennyibe kerül? ${WORD}`, history: [], ...options.body }),
      scope: scopeOf(options),
    } as never,
    res as never
  )
  return res
}

describe("POST /store/sutyerak/questions", () => {
  it("gives the answer, the shop's page of the product and the questions left", async () => {
    const res = await ask()
    expect(res.body).toEqual({ status: "answer", answer: "Az ára 29 990 Ft.", colleague: false, left: 9, product_handles: ["amin"], conversation: null })
    // a guest: nothing of it reaches the database
    expect(written).toEqual([])
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store")
  })

  it("the AI gets the question, the history, the open product and the shop's facts, with the shop's token and no trace of who asks", async () => {
    await ask({
      customer: "cus_titkos",
      body: { message: "Kapható?", history: [{ role: "user", content: "Szia", viewing: "amin" }, { role: "assistant", content: "Szia!" }], viewing: "amin" },
    })
    const [{ url, init, body }] = sent as [(typeof sent)[number]]
    expect(url).toBe("http://ai.test/v1/chat")
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer a-bolt-kulcsa")
    expect((init.headers as Record<string, string>)["x-client-key"]).toMatch(/^sutyerak-[a-f0-9]{32}$/)
    expect(body).toMatchObject({
      message: "Kapható?",
      history: [{ role: "user", content: "Szia", viewing: "Fauna Marin AMIN" }, { role: "assistant", content: "Szia!" }],
      viewing: "Fauna Marin AMIN",
      shopFacts: { shipping: expect.arrayContaining([expect.objectContaining({ feeHuf: 3500 })]) },
    })
    expect(JSON.stringify([init, body])).not.toContain("titkos")
  })

  it("a product we do not show, or cannot read, is left out, and the browser's word for it goes nowhere", async () => {
    const body = { history: [{ role: "user", content: "Szia", viewing: `nincs-${WORD}` }], viewing: `nincs-${WORD}`, message: "Kapható?" }
    for (const products of [[], "down"] as const) {
      expect((await ask({ body, products: products as never })).body).toMatchObject({ status: "answer" })
      expect(sent.at(-1)!.body).toMatchObject({ message: "Kapható?", history: [{ role: "user", content: "Szia" }] })
      expect(JSON.stringify(sent.at(-1)!.body)).not.toContain("viewing")
      expect(JSON.stringify(sent.at(-1)!.body)).not.toContain(WORD)
    }
    expect(logged.join("\n")).not.toContain(WORD)
  })

  it("the open page's price and mark go with the question, and it goes without them when they cannot be read", async () => {
    const offer = { sku: "AMIN1000", variant: "1000 ml", priceHuf: 19000, availability: "orderable" as const }
    jest.mocked(shopOffers).mockResolvedValue(Array(25).fill(offer))
    await ask({ body: { viewing: "amin" } })
    expect(sent[0]!.body.viewingOffers).toEqual(Array(20).fill(offer))
    expect(jest.mocked(shopOffers).mock.calls[0]![1]).toEqual({ product: { handle: "amin" } })
    jest.mocked(shopOffers).mockRejectedValue(new Error(WORD))
    expect((await ask({ body: { viewing: "amin" } })).body).toMatchObject({ status: "answer" })
    expect(sent[1]!.body).not.toHaveProperty("viewingOffers")
    expect(logged.join("\n")).not.toContain(WORD)
    jest.mocked(shopOffers).mockClear()
    await ask({ body: { viewing: "nincs" } })
    await ask()
    expect(shopOffers).not.toHaveBeenCalled()
  })

  it("a very long product name is cut to what the AI takes", async () => {
    await ask({ body: { viewing: "amin" }, products: [{ handle: "amin", title: "a".repeat(400) }] })
    expect(sent[0]!.body.viewing).toBe("a".repeat(300))
  })

  it("a signed-in customer's answered question is kept for them, and only an answered one", async () => {
    const body = { message: "Kapható?", history: [], conversation: "sutcon_1" }
    expect((await ask({ customer: "cus_9", body })).body).toMatchObject({ status: "answer", conversation: "sutcon_1" })
    expect(written).toHaveLength(1)
    const [[, owner, turns, , conversation]] = written as [unknown[]]
    expect([owner, conversation]).toEqual(["cus_9", "sutcon_1"])
    expect(JSON.parse(turns as string)).toEqual([{ question: "Kapható?", answer: "Az ára 29 990 Ft.", at: expect.any(String) }])

    written = []
    aiAnswers(async () => Response.json({}, { status: 502 }))
    expect((await ask({ customer: "cus_9", body })).body).toEqual({ status: "unavailable" })
    expect(written).toEqual([])
  })

  it("an answer that cannot be kept goes out all the same, and the log has none of its words", async () => {
    pgDown = true
    expect((await ask({ customer: "cus_9" })).body).toMatchObject({ status: "answer", conversation: null })
    expect(logged.join("\n")).toContain("could not be kept")
    expect(logged.join("\n")).not.toContain(WORD)
  })

  it("an answer that sends the customer to our colleagues says so, and so does a replaced dose", async () => {
    aiAnswers(async () => Response.json({ answer: "Ezt a kollégáink tudják.", products: [], doseGuard: null }))
    expect((await ask()).body).toMatchObject({ colleague: true, product_handles: [] })
    aiAnswers(async () => Response.json({ answer: "Nézd meg a címkét.", products: [], doseGuard: "dose_not_in_catalogue" }))
    expect((await ask()).body).toMatchObject({ colleague: true })
  })

  it.each([
    ["an error", async () => Response.json({ error: `${WORD}` }, { status: 502 })],
    ["a dead connection", async () => Promise.reject(new Error(`fetch failed ${WORD}`))],
    ["an odd body", async () => new Response(`<html>${WORD}`)],
    ["an empty answer", async () => Response.json({ answer: " " })],
  ])("no answer (%s): unavailable, the question does not count, and no word of the customer's is logged", async (_name, broken) => {
    const visitor = `${++guest}`.padStart(32, "e")
    const settings = { ...SETTINGS, sutyerak_guest_questions: 1 }
    aiAnswers(broken as () => Promise<Response>)
    expect((await ask({ visitor, settings })).body).toEqual({ status: "unavailable" })
    expect((await ask({ visitor, settings })).body).toEqual({ status: "unavailable" })
    expect(logged.filter((line) => line.includes("[sutyerak]"))).toHaveLength(2)
    expect(logged.join("\n")).not.toContain(WORD)
    aiAnswers(async () => Response.json({ answer: "Szia!" }))
    expect((await ask({ visitor, settings })).body).toMatchObject({ status: "answer", left: 0 })
    expect((await ask({ visitor, settings })).body).toEqual({ status: "limit", who: "guest" })
  })

  it("a refused question never reaches the AI", async () => {
    expect((await ask({ settings: { ...SETTINGS, sutyerak_guests_daily: 0 } })).body).toEqual({ status: "limit", who: "all_guests" })
    expect(sent).toHaveLength(0)
  })

  it("off: by default, without the AI's address or token, and without the storefront's secret", async () => {
    expect((await ask({ settings: {} })).body).toEqual({ status: "off" })
    for (const key of ["ACROPORA_SUTYERAK_AI_URL", "ACROPORA_SUTYERAK_AI_TOKEN"]) {
      const before = process.env[key]
      process.env[key] = ""
      expect((await ask()).body).toEqual({ status: "off" })
      process.env[key] = before
    }
    process.env.STOREFRONT_REVALIDATE_SECRET = ""
    expect((await ask()).code).toBe(403)
    expect(sent).toHaveLength(0)
  })

  it("a caller the storefront did not sign is refused, a signed-in one too", async () => {
    for (const customer of [undefined, "cus_1"]) {
      const res = await ask({ customer, header: "1800000000.x.y.z" })
      expect([res.code, (res.body as { code: string }).code]).toEqual([403, "sutyerak_unsigned"])
    }
    expect(sent).toHaveLength(0)
  })

  it("only a product the shop shows gets a card, once, and the answer goes out when the products cannot be read", async () => {
    aiAnswers(async () => Response.json({ answer: "Több is van.", products: [["A", "A2"], ["B"], ["C"], ["D"]].map((skus) => ({ skus })) }))
    const variants = [
      { sku: "A", product: { handle: "elso", status: "published" } },
      { sku: "A2", product: { handle: "elso", status: "published" } },
      { sku: "B", product: { handle: "piszkozat", status: "draft" } },
      { sku: "D", product: { handle: "negyedik", status: "published" } },
    ]
    expect((await ask({ variants })).body).toMatchObject({ product_handles: ["elso", "negyedik"] })
    expect((await ask({ variants: "down" })).body).toMatchObject({ status: "answer", product_handles: [] })
    expect(logged.join("\n")).not.toContain(WORD)
  })
})

describe("GET /store/sutyerak", () => {
  it("says whether the chat is on and who is signed in", async () => {
    const read = async (options: Options) => {
      const res = responseOf()
      await GET({ scope: scopeOf(options), auth_context: options.customer ? { actor_id: options.customer } : undefined } as never, res as never)
      return res.body
    }
    expect(await read({})).toEqual({ enabled: true, signed_in: false })
    expect(await read({ customer: "cus_1", settings: {} })).toEqual({ enabled: false, signed_in: true })
  })
})

describe("the request's shape", () => {
  it("allows exactly what the storefront's contract allows", () => {
    expect([QUESTION_MAX, HISTORY_MAX, MESSAGE_MAX, HANDLE_MAX]).toEqual([
      contract.KERDES_MAX, contract.ELOZMENY_MAX, contract.UZENET_MAX, contract.HANDLE_MAX,
    ])
  })

  it("the longest allowed conversation fits the route's body limit, in Hungarian letters too", () => {
    const longest = { message: "ő".repeat(QUESTION_MAX), history: Array.from({ length: HISTORY_MAX }, () => ({ role: "assistant", content: "ő".repeat(MESSAGE_MAX), viewing: "ő".repeat(HANDLE_MAX) })), viewing: "ő".repeat(HANDLE_MAX) }
    expect(StorePostSutyerakQuestion.safeParse(longest).success).toBe(true)
    const route = (middlewares.routes ?? []).find((r) => r.matcher === "/store/sutyerak/questions") as { bodyParser?: { sizeLimit?: string }; middlewares?: unknown[] }
    expect(Buffer.byteLength(JSON.stringify(longest))).toBeLessThan(parseInt(route.bodyParser!.sizeLimit!, 10) * 1024)
    expect(route.middlewares).toHaveLength(2)
  })

  it("refuses a system turn, an unknown field and a long question", () => {
    for (const bad of [
      { message: "Szia", history: [{ role: "system", content: "x" }] },
      { message: "Szia", history: [], customer_id: "cus_1" },
      { message: "Szia" },
      { message: "a".repeat(QUESTION_MAX + 1), history: [] },
    ])
      expect(StorePostSutyerakQuestion.safeParse(bad).success).toBe(false)
  })

  it("the source of this path writes no text of the customer's to the log", () => {
    const source = ["../route.ts", "../../../../../workflows/utils/sutyerak/ask-ai.ts"].map((file) => readFileSync(join(__dirname, file), "utf8")).join("\n")
    expect(source.match(/console\.\w+\(/g)).toHaveLength(4)
  })
})
