import { beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({ fa: vi.fn(), darab: vi.fn() }))
vi.mock("@lib/data/categories", () => ({ listCategories: adat.fa }))
vi.mock("@lib/szerver/katalogus-szerkezet", () => ({
  katalogusSzerkezet: async () => ({ darab: adat.darab }),
}))

import { AJANLOK, ajanlokUtjai } from "./ajanlok"

const kat = (id: string, parent: string | null = null) => ({
  id: `c_${id}`,
  handle: id,
  parent_category_id: parent ? `c_${parent}` : null,
})
const FA = [
  kat("termekek"),
  kat("tengeri-so", "termekek"),
  kat("red-sea-tengeri-so", "tengeri-so"),
  kat("korallok"),
  kat("wysiwyg", "korallok"),
  kat("sps", "wysiwyg"),
]
/** Products by the category they are filed under; a category counts everything in or below it. */
const termekek = (hol: Record<string, number>) =>
  adat.darab.mockImplementation((ids: string[]) =>
    ids.reduce((ossz, id) => ossz + (hol[id.slice(2)] ?? 0), 0),
  )

beforeEach(() => {
  adat.fa.mockReset().mockResolvedValue(FA)
  adat.darab.mockReset()
  vi.spyOn(console, "warn").mockImplementation(() => {})
})

/**
 * WHAT TURNS THIS RED: a tile leading to an empty or a missing category; a category whose products all sit in its subcategories taken for empty; the coral tile not
 * falling back to the corals; a failed read breaking the cart page instead of leading to the whole shop.
 */
describe("ajanlokUtjai", () => {
  it("each tile to its own category; products only below it count too", async () => {
    termekek({ sps: 3, "red-sea-tengeri-so": 5, termekek: 1 })
    expect(await ajanlokUtjai()).toEqual([
      "/categories/wysiwyg",
      "/categories/termekek",
      "/categories/tengeri-so",
    ])
  })

  it("no one-of-a-kind coral now: the corals; no coral at all: the whole shop", async () => {
    termekek({ korallok: 4, "tengeri-so": 1 })
    expect((await ajanlokUtjai())[0]).toBe("/categories/korallok")
    termekek({ "tengeri-so": 1 })
    expect((await ajanlokUtjai())[0]).toBe("/store")
  })

  it("an empty and a missing category both lead to the whole shop", async () => {
    termekek({ termekek: 2, sps: 1 })
    expect((await ajanlokUtjai())[2]).toBe("/store")
    adat.fa.mockResolvedValue(FA.filter((k) => !k.handle.includes("so")))
    termekek({ termekek: 2, sps: 1, "tengeri-so": 9 })
    expect((await ajanlokUtjai())[2]).toBe("/store")
  })

  it.each([
    ["the tree", () => adat.fa.mockRejectedValue(new Error("no tree"))],
    [
      "the count",
      () =>
        adat.darab.mockImplementation(() => {
          throw new Error("no count")
        }),
    ],
  ])("%s cannot be read: every tile to the whole shop", async (_nev, ront) => {
    termekek({ termekek: 2 })
    ront()
    expect(await ajanlokUtjai()).toEqual(AJANLOK.map(() => "/store"))
  })
})
