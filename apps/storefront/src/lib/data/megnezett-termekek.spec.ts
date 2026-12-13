import { beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({ listProducts: vi.fn() }))
vi.mock("./products", () => adat)

import { megnezettKartyak } from "./megnezett-termekek"

const p = (handle: string) => ({
  id: `id-${handle}`,
  handle,
  title: `T ${handle}`,
  thumbnail: null,
  variants: [],
})

beforeEach(() => {
  adat.listProducts.mockReset()
})

/**
 * A "NEMREG NEZTED" ADATA. MI PIROSIT: ha ervenytelen handle a boltig jutna; ha ures lista is lekerdezne; ha a hatar (hat) nem allna; ha a bongeszo sorrendje elveszne; ha ismetlodo handle ketszer jelenne meg;
 * ha nem csak egyszeru adat menne vissza.
 */
describe("megnezettKartyak", () => {
  it("nothing valid: nothing asked", async () => {
    expect(await megnezettKartyak([], "hu")).toEqual([])
    expect(await megnezettKartyak("h1" as never, "hu")).toEqual([])
    expect(await megnezettKartyak(null as never, "hu")).toEqual([])
    expect(await megnezettKartyak(["a/b", "", "x?y=1"], "hu")).toEqual([])
    expect(adat.listProducts).not.toHaveBeenCalled()
  })

  it("at most six, each once, in the browser's order, as plain data", async () => {
    const handles = ["h1", "h2", "h2", "h3", "h4", "h5", "h6", "h7", "bad/x"]
    adat.listProducts.mockImplementation(
      async (arg: { queryParams: { handle: string[] } }) => {
        return {
          response: {
            products: [...arg.queryParams.handle].reverse().map((h) => p(h)),
          },
        }
      },
    )
    const lista = await megnezettKartyak(handles, "hu")
    expect(adat.listProducts.mock.calls[0][0].queryParams.handle).toEqual([
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
    ])
    expect(lista.map((k) => k.handle)).toEqual([
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
    ])
    expect(Object.keys(lista[0]).sort()).toEqual([
      "ar",
      "handle",
      "id",
      "thumbnail",
      "title",
    ])
  })
})
