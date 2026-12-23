import { describe, expect, it } from "vitest"

import { szerkezetEpit, type SzerkezetTermek } from "./katalogus-szerkezet"

const termek = (
  id: string,
  kategoriak: string[],
  extra: Partial<SzerkezetTermek> = {},
): SzerkezetTermek => ({
  id,
  thumbnail: `${id}.jpg`,
  categories: kategoriak.map((k) => ({ id: k })),
  ...extra,
})
const valtozat = (ar: number, db = 1) => ({
  variants: [
    {
      manage_inventory: true,
      allow_backorder: false,
      inventory_quantity: db,
      calculated_price: { calculated_amount: ar },
    },
  ],
})

/**
 * THE CATALOGUE'S STRUCTURE replaces the shop's own per-category queries, so it has to answer what they answered. WHAT TURNS IT RED: a
 * product in two categories of one subtree counted twice (the menu would show more products than the page lists); a product read twice
 * between two pages counted twice; the unbranded or uncategorised product left out of the whole-shop brand list; the tile photo coming
 * from an accessory, a sold-out product or beyond the first thirty.
 */
describe("szerkezetEpit", () => {
  it("counts a product once in a subtree, and once when the read returned it twice", () => {
    const sz = szerkezetEpit([
      termek("a", ["szulo", "gyerek"]),
      termek("b", ["gyerek"]),
      termek("a", ["szulo", "gyerek"]),
    ])
    expect(sz.darab(["szulo", "gyerek"])).toBe(2)
    expect(sz.darab(["szulo"])).toBe(1)
    expect(sz.darab(["nincs-ilyen"])).toBe(0)
    expect(sz.darab([])).toBe(0)
  })

  it("brands: of a category, or of the whole shop with the uncategorised products too", () => {
    const ati = { collection: { id: "ati", title: "ATI" } }
    const sz = szerkezetEpit([
      termek("a", ["k"], ati),
      termek("b", [], ati),
      termek("c", ["k"]),
    ])
    expect(sz.markak("k")).toEqual([{ id: "ati", nev: "ATI", szam: 1 }])
    expect(sz.markak()).toEqual([{ id: "ati", nev: "ATI", szam: 2 }])
  })

  it("tile photos: purchasable, with a photo, the most expensive first, from the first thirty products only", () => {
    const sz = szerkezetEpit([
      termek("olcso", ["k"], valtozat(100)),
      termek("elfogyott", ["k"], valtozat(9000, 0)),
      termek("fotonelkul", ["k"], { ...valtozat(8000), thumbnail: null }),
      termek("draga", ["k"], valtozat(500)),
      ...Array.from({ length: 26 }, (_, i) =>
        termek(`t${i}`, ["k"], valtozat(1, 0)),
      ),
      termek("harmincegyedik", ["k"], valtozat(99999)),
    ])
    expect(sz.kepJeloltek(["k"])).toEqual(["draga.jpg", "olcso.jpg"])
  })

  it("the first photo keeps the shop's order across several categories", () => {
    const sz = szerkezetEpit([
      termek("fotonelkul", ["b"], { thumbnail: null }),
      termek("elso", ["b"]),
      termek("masodik", ["a"]),
    ])
    expect(sz.elsoKep(["a", "b"])).toBe("elso.jpg")
    expect(sz.elsoKep(["c"])).toBeNull()
  })
})
