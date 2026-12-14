import { describe, expect, it } from "vitest"

import { osszesKategoriaFa, type FaKategoria } from "./fa"

/**
 * AZ "OSSZES KATEGORIA" FA (card adf9ee85). MI PIROSIT: ha a gyokerek nem a kapott (nem ures, rank szerinti) sorrendben allnanak, vagy egy
 * nem kapott (ures) gyoker is megjelenne; ha a gyerekek nem rank szerint allnanak; ha a mely szint (unoka alatt) elveszne; ha a megjelenitesi
 * nev nem nyerne; ha handle nelkuli kategoria csomopont lenne; ha ciklusos adat vegtelen bejarast adna.
 */
const k = (
  id: string,
  szulo: string | null,
  rank: number,
  handle: string | null = id,
): FaKategoria => ({
  id,
  name: id.toUpperCase(),
  handle,
  rank,
  parent_category_id: szulo,
})

describe("osszesKategoriaFa", () => {
  const mind = [
    k("termekek", null, 0),
    k("halak", null, 1),
    k("ures", null, 2),
    k("szurok", "termekek", 2),
    k("vilagitas", "termekek", 1),
    k("led", "vilagitas", 0),
    k("led-mini", "led", 0),
    k("nincs", "termekek", 3, null),
    k("alatta", "nincs", 0),
  ]

  it("the roots in the given order only; the children by rank; every depth; no handle, no node", () => {
    const fa = osszesKategoriaFa(
      mind,
      ["halak", "termekek"],
      new Map([
        ["halak", 12],
        ["termekek", 500],
      ]),
      new Map([["vilagitas", "Világítás"]]),
    )
    expect(fa.map((c) => [c.id, c.darab])).toEqual([
      ["halak", 12],
      ["termekek", 500],
    ])
    const termekek = fa[1]!
    expect(termekek.gyerekek.map((c) => c.id)).toEqual(["vilagitas", "szurok"])
    expect(termekek.gyerekek[0]!.nev).toBe("Világítás")
    expect(termekek.gyerekek[0]!.darab).toBeNull()
    expect(termekek.gyerekek[0]!.gyerekek[0]!.gyerekek[0]!.id).toBe("led-mini")
  })

  it("a child id given as a root is not a root; a cycle ends", () => {
    const ciklus = [k("a", null, 0), k("b", "c", 0), k("c", "b", 0)]
    expect(osszesKategoriaFa(ciklus, ["a", "b"]).map((c) => c.id)).toEqual([
      "a",
    ])
  })
})
