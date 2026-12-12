import { beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({ listProducts: vi.fn() }))
vi.mock("./products", () => adat)

import { megnezettKiegeszitok } from "./uj-kezdolap-megnezett"

const termek = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  handle: `h-${id}`,
  title: `T ${id}`,
  thumbnail: null,
  metadata: null,
  variants: [],
  ...over,
})
const valasz = (products: unknown[]) => ({
  response: { products, count: products.length },
})

beforeEach(() => adat.listProducts.mockReset())

/**
 * A "MERT EZT NEZTED" ADATA (A v2). MI PIROSIT: ha ervenytelen handle-lel kerdezne a boltot; ha a kiegeszitok nem a gondozott lista sorrendjeben jonnek; ha kiegeszito nelkuli termeknel
 * sort adna; ha az eredmeny nem csak egyszeru adat (a kliens nem kap szerver-komponenst); ha a hatarnal tobb jonne (hat).
 */
describe("megnezettKiegeszitok", () => {
  it("an invalid handle asks nothing", async () => {
    expect(await megnezettKiegeszitok("", "hu")).toBeNull()
    expect(await megnezettKiegeszitok("a/b?x=1", "hu")).toBeNull()
    expect(adat.listProducts).not.toHaveBeenCalled()
  })

  it("an unknown product, or one without curated accessories, is null", async () => {
    adat.listProducts.mockResolvedValueOnce(valasz([]))
    expect(await megnezettKiegeszitok("nincs", "hu")).toBeNull()
    adat.listProducts.mockResolvedValueOnce(valasz([termek("a")]))
    expect(await megnezettKiegeszitok("a", "hu")).toBeNull()
    expect(adat.listProducts).toHaveBeenCalledTimes(2)
  })

  it("the accessories come in the curated order, as plain data, at most six", async () => {
    const azonositok = Array.from({ length: 8 }, (_, i) => `acc${i}`)
    adat.listProducts.mockResolvedValueOnce(
      valasz([
        termek("fo", {
          metadata: { unas_accessory_ids: azonositok.join(",") },
        }),
      ]),
    )
    adat.listProducts.mockResolvedValueOnce(
      valasz([...azonositok].reverse().map((id) => termek(id))),
    )
    const eredmeny = await megnezettKiegeszitok("fo", "hu")
    expect(eredmeny?.cim).toBe("T fo")
    expect(eredmeny?.termekek.map((t) => t.id)).toEqual(azonositok.slice(0, 6))
    expect(Object.keys(eredmeny!.termekek[0]).sort()).toEqual([
      "ar",
      "handle",
      "id",
      "thumbnail",
      "title",
    ])
  })
})
