// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  szerkezetEpit,
  type SzerkezetTermek,
} from "@lib/util/katalogus-szerkezet"

const sdk = vi.hoisted(() => ({ client: { fetch: vi.fn() } }))
const szerkezet = vi.hoisted(() => ({ katalogusSzerkezet: vi.fn() }))
vi.mock("server-only", () => ({}))
vi.mock("@lib/config", () => ({ sdk }))
vi.mock("./cookies", () => ({ getPublicCacheOptions: async () => ({}) }))
vi.mock("@lib/szerver/katalogus-szerkezet", () => szerkezet)

import { listNonEmptyRootCategories } from "./categories"

const kat = (id: string, parent_category_id: string | null = null) => ({
  id,
  name: id,
  handle: id,
  rank: 0,
  parent_category_id,
})
const KATEGORIAK = [
  kat("gerinctelenek"),
  kat("garnelak", "gerinctelenek"),
  kat("kagylok", "gerinctelenek"),
  kat("lehabzok", "gerinctelenek"),
  kat("atb-lehabzok", "lehabzok"),
  kat("nyos-lehabzok", "lehabzok"),
  kat("ures-gyoker"),
]
const termek = (id: string, kategoria: string): SzerkezetTermek => ({
  id,
  categories: [{ id: kategoria }],
  variants: [{ manage_inventory: true, inventory_quantity: 3 }],
})
const elfogyott = (id: string, kategoria: string): SzerkezetTermek => ({
  ...termek(id, kategoria),
  variants: [
    { manage_inventory: true, allow_backorder: false, inventory_quantity: 0 },
  ],
})

type Csomopont = {
  id: string
  empty?: boolean
  category_children?: Csomopont[] | null
}
/** Every category of the tree with its mark, `id: true` when empty. */
const jelolesek = (fa: readonly Csomopont[]): Record<string, boolean> =>
  Object.assign(
    {},
    ...fa.map((k) => ({
      [k.id]: k.empty === true,
      ...jelolesek(k.category_children ?? []),
    })),
  )

beforeEach(() => {
  sdk.client.fetch.mockReset().mockResolvedValue({
    product_categories: KATEGORIAK,
    count: KATEGORIAK.length,
  })
  szerkezet.katalogusSzerkezet
    .mockReset()
    .mockResolvedValue(
      szerkezetEpit([
        elfogyott("p1", "garnelak"),
        termek("p2", "nyos-lehabzok"),
      ]),
    )
})

/**
 * WHICH CATEGORIES OF THE MENU'S TREE ARE EMPTY (task t-20261226-ures-menupont). WHAT TURNS IT RED: an empty child or grandchild left
 * unmarked (the menu would open an empty page); a parent whose products all sit in its subcategories marked; a category with only
 * sold-out products marked; a failed count emptying the menu or failing the page; a request per category.
 */
describe("listNonEmptyRootCategories: the empty mark", () => {
  it("marks what has no product in or below it, on both levels; sold out is not empty", async () => {
    const { gyokerek } = await listNonEmptyRootCategories()
    expect(jelolesek(gyokerek)).toEqual({
      gerinctelenek: false,
      garnelak: false,
      kagylok: true,
      lehabzok: false,
      "atb-lehabzok": true,
      "nyos-lehabzok": false,
    })
  })

  it("asks the shop for the category list only", async () => {
    await listNonEmptyRootCategories()
    expect(sdk.client.fetch).toHaveBeenCalledTimes(1)
  })

  it("when the count cannot be read every category stays, unmarked and without a number", async () => {
    const figyelmeztetes = vi
      .spyOn(console, "warn")
      .mockImplementation(() => {})
    szerkezet.katalogusSzerkezet.mockRejectedValue(new Error("502"))
    const { gyokerek, szamok, nevek } = await listNonEmptyRootCategories()
    expect(jelolesek(gyokerek)).toEqual(
      Object.fromEntries(KATEGORIAK.map(({ id }) => [id, false])),
    )
    expect(szamok.size).toBe(0)
    expect(nevek.size).toBe(KATEGORIAK.length)
    expect(figyelmeztetes).toHaveBeenCalledTimes(1)
    figyelmeztetes.mockRestore()
  })
})
