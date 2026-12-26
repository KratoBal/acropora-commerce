import { beforeEach, describe, expect, it, vi } from "vitest"

const mock = vi.hoisted(() => ({ csempek: vi.fn() }))
vi.mock("../templates/commerce/kategoria-csempek.data", () => ({
  kategoriaCsempek: mock.csempek,
}))

import type { HttpTypes } from "@medusajs/types"

import { osszesKategoriaCsoportok } from "./csoportok"
import type { FaCsomopont } from "./fa"

const kat = (
  id: string,
  metadata?: Record<string, unknown>,
): HttpTypes.StoreProductCategory =>
  ({ id, name: id, handle: id, metadata }) as HttpTypes.StoreProductCategory
const cs = (
  id: string,
  nev: string,
  gyerekek: FaCsomopont[] = [],
  darab: number | null = null,
): FaCsomopont => ({ id, nev, handle: id, darab, gyerekek })

beforeEach(() => {
  mock.csempek.mockReset().mockImplementation(async (gyerekek) =>
    gyerekek.map((g: { kategoria: { id: string }; nev: string }) => ({
      id: g.kategoria.id,
      nev: g.nev,
    })),
  )
})

/**
 * AZ OSSZES KATEGORIA OLDAL CSOPORTJAI. MI PIROSIT: ha a csempe a gyoker TOBBI szintjet (unokat) is kapna; ha a menubol kivett kategoria (`show_in_menu: false`) csempet kapna; ha a csoport nev nem a fa megjelenitendo neve lenne;
 * ha a kategoria-lapon hasznalt csempe-adatot nem a gyoker sajat gyerekeivel hivna (egy hivas gyokerenkent).
 */
describe("osszesKategoriaCsoportok", () => {
  it("gives each root the tiles of its DIRECT children only, with the tree's display names", async () => {
    const fa = [
      cs("termekek", "Termékek", [
        cs("vilagitas", "Világítás (LED)", [cs("led", "LED")]),
        cs("szuro", "Szűrés"),
      ]),
      cs("halak", "Halak"),
    ]
    const mind = ["termekek", "vilagitas", "szuro", "led", "halak"].map((i) =>
      kat(i),
    )
    const ki = await osszesKategoriaCsoportok(fa, mind)
    expect(ki.map((c) => c.gyoker.id)).toEqual(["termekek", "halak"])
    expect(ki[0]!.csempek.map((c: { id: string }) => c.id)).toEqual([
      "vilagitas",
      "szuro",
    ])
    expect(ki[0]!.csempek.map((c: { nev: string }) => c.nev)).toEqual([
      "Világítás (LED)",
      "Szűrés",
    ])
    expect(ki[1]!.csempek).toEqual([])
    expect(mock.csempek).toHaveBeenCalledTimes(2)
  })

  it("a category hidden from the menu gets no tile", async () => {
    const fa = [cs("termekek", "Termékek", [cs("a", "A"), cs("b", "B")])]
    const mind = [kat("termekek"), kat("a"), kat("b", { show_in_menu: false })]
    const ki = await osszesKategoriaCsoportok(fa, mind)
    expect(ki[0]!.csempek.map((c: { id: string }) => c.id)).toEqual(["a"])
  })

  it("an empty category gets no tile, and the empty ids go on to the tiles' own lists", async () => {
    const fa = [cs("termekek", "Termékek", [cs("a", "A"), cs("acropora", "B")])]
    const mind = ["termekek", "a", "acropora"].map((i) => kat(i))
    const uresek = new Set(["acropora", "kagylok"])
    const ki = await osszesKategoriaCsoportok(fa, mind, uresek)
    expect(ki[0]!.csempek.map((c: { id: string }) => c.id)).toEqual(["a"])
    expect(mock.csempek.mock.calls[0]![1]).toBe(uresek)
  })

  it("a child missing from the full list gets no tile (no metadata to judge it by)", async () => {
    const fa = [cs("termekek", "Termékek", [cs("a", "A"), cs("x", "X")])]
    const ki = await osszesKategoriaCsoportok(fa, [kat("termekek"), kat("a")])
    expect(ki[0]!.csempek.map((c: { id: string }) => c.id)).toEqual(["a"])
  })
})
