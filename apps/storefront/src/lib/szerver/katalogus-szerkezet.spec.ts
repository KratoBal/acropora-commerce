import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({ client: { fetch: vi.fn() } }))
vi.mock("@lib/config", () => ({ sdk }))
vi.mock("@lib/data/regions", () => ({
  getRegion: vi.fn(async () => ({ id: "reg_hu" })),
}))

import {
  katalogusSzerkezet,
  SZERKEZET_FRISSITES_MS,
  SZERKEZET_UJRAPROBA_MS,
  szerkezetFigyelo,
  szerkezetUjraolvasas,
} from "./katalogus-szerkezet"

const KULCS = Symbol.for("acropora.katalogus-szerkezet")
type Opciok = {
  query: { offset: number; fields: string }
  cache: string
  next?: unknown
}

/**
 * A shop with `n` products, all in category `k`. It answers like the real Store API (measured 2026-12-23 on the test shop): only
 * `*categories` brings the categories, `categories.id` brings the products with none.
 */
const bolt =
  (n: number) =>
  async (_ut: string, { query }: Opciok) => ({
    count: n,
    products: Array.from({ length: n }, (_, i) => ({
      id: `p${i}`,
      categories: query.fields.split(",").includes("*categories")
        ? [{ id: "k" }]
        : [],
    })).slice(query.offset, query.offset + 100),
  })
const opciok = () =>
  sdk.client.fetch.mock.calls.map((hivas) => hivas[1] as Opciok)

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, "error").mockImplementation(() => {})
  sdk.client.fetch.mockReset().mockImplementation(bolt(250))
})
afterEach(() => {
  delete (globalThis as { [KULCS]?: unknown })[KULCS]
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/**
 * THE STRUCTURE KEPT IN MEMORY (card bcc3abed). WHAT TURNS IT RED: pages made at the same time each reading the whole catalogue (that is
 * the queue this removes); a page's read being `no-store` (the page would turn dynamic); the timer's or the category event's read coming
 * from the page cache (it would refresh nothing); a failed refresh emptying the menu; an answer without categories accepted as an empty
 * shop; a read that began BEFORE a category change counted as fresh.
 */
describe("katalogusSzerkezet", () => {
  it("pages made together share ONE read of the whole catalogue, and later pages read nothing", async () => {
    const [a, b] = await Promise.all([
      katalogusSzerkezet(),
      katalogusSzerkezet(),
    ])
    expect(a).toBe(b)
    expect(a.darab(["k"])).toBe(250)
    expect(opciok().map(({ query }) => query.offset)).toEqual([0, 100, 200])
    await katalogusSzerkezet()
    expect(sdk.client.fetch).toHaveBeenCalledTimes(3)
  })

  it("a page's own read stays cacheable", async () => {
    await katalogusSzerkezet()
    for (const o of opciok())
      expect(o).toMatchObject({
        cache: "force-cache",
        next: { revalidate: SZERKEZET_FRISSITES_MS / 1000 },
      })
  })

  it("the timer reads at start and every ten minutes, from the shop itself; a page never waits for it", async () => {
    szerkezetFigyelo()
    szerkezetFigyelo()
    await vi.advanceTimersByTimeAsync(0)
    expect(sdk.client.fetch).toHaveBeenCalledTimes(3)
    expect(opciok().every(({ cache }) => cache === "no-store")).toBe(true)

    // the second round never answers: the page still gets the first one
    sdk.client.fetch.mockReturnValue(new Promise(() => {}))
    await vi.advanceTimersByTimeAsync(SZERKEZET_FRISSITES_MS)
    expect(sdk.client.fetch).toHaveBeenCalledTimes(4)
    expect((await katalogusSzerkezet()).darab(["k"])).toBe(250)
  })

  it("a shop that is not up yet is asked again soon, and a failed refresh keeps the last structure", async () => {
    sdk.client.fetch.mockRejectedValueOnce(new Error("ECONNREFUSED"))
    szerkezetFigyelo()
    await vi.advanceTimersByTimeAsync(0)
    expect(sdk.client.fetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(SZERKEZET_UJRAPROBA_MS)
    expect(sdk.client.fetch).toHaveBeenCalledTimes(4)

    sdk.client.fetch.mockRejectedValue(new Error("502"))
    await vi.advanceTimersByTimeAsync(SZERKEZET_FRISSITES_MS)
    expect((await katalogusSzerkezet()).darab(["k"])).toBe(250)
  })

  it("an answer without a single category is an error, not an empty shop", async () => {
    await katalogusSzerkezet()
    sdk.client.fetch.mockResolvedValue({ count: 1, products: [{ id: "p" }] })
    await expect(szerkezetUjraolvasas()).rejects.toThrow("category")
    expect((await katalogusSzerkezet()).darab(["k"])).toBe(250)
  })

  it("after a category change a NEW read starts, not the one already running", async () => {
    let elsoKesz = () => {}
    sdk.client.fetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          elsoKesz = () =>
            resolve({
              count: 1,
              products: [{ id: "regi", categories: [{ id: "k" }] }],
            })
        }),
    )
    const lap = katalogusSzerkezet()
    await vi.advanceTimersByTimeAsync(0)
    const ujra = szerkezetUjraolvasas()
    elsoKesz()
    expect((await lap).darab(["k"])).toBe(1)
    await ujra
    expect((await katalogusSzerkezet()).darab(["k"])).toBe(250)
    expect(opciok().at(-1)?.cache).toBe("no-store")
  })
})
