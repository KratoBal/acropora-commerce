import { describe, expect, it } from "vitest"

import { oszlopSorok, type OszlopKategoria } from "./sorok"

/**
 * A KATEGORIA-OSZLOP SORAI (A v2). MI PIROSIT: ha a `Termekek` kontener maga sor lenne; ha a kontener gyerekei kimaradnanak vagy a gyokerek elol nem allnanak; ha ures vagy handle nelkuli
 * kategoria sor lenne (link nelkuli sor); ha a rank szerinti sorrend elcsuszna; ha a lista tullepne a hatart; ha ugyanaz a kategoria ketszer szerepelne; ha a rovidebb megjelenitesi nev elvesznne.
 */
const kat = (
  id: string,
  name: string,
  rank: number,
  children: OszlopKategoria[] = [],
): OszlopKategoria => ({
  id,
  name,
  handle: id,
  rank,
  category_children: children,
})
const SZAMOK = (o: Record<string, number>) => new Map(Object.entries(o))

describe("oszlopSorok", () => {
  const gyokerek = [
    kat("termekek", "Termékek", 0, [
      kat("vilagitas", "Világítástechnika", 2),
      kat("szurok", "Szűrők", 1),
      kat("ures", "Üres", 3),
    ]),
    kat("halak", "Halak", 2),
    kat("korallok", "Korallok", 3),
    kat("gerinctelenek", "Gerinctelenek", 1),
  ]
  const szamok = SZAMOK({
    termekek: 500,
    halak: 126,
    korallok: 8,
    gerinctelenek: 18,
    vilagitas: 71,
    szurok: 97,
    ures: 0,
  })

  it("the roots first (by rank), then the children of the Termekek container (by rank); the container itself and the empty ones are not rows", () => {
    expect(oszlopSorok(gyokerek, szamok).map((s) => s.id)).toEqual([
      "gerinctelenek",
      "halak",
      "korallok",
      "szurok",
      "vilagitas",
    ])
  })

  it("carries the whole-subtree count, and the shorter display name when there is one", () => {
    const sorok = oszlopSorok(
      gyokerek,
      szamok,
      new Map([["vilagitas", "Világítás"]]),
    )
    expect(sorok.find((s) => s.id === "halak")?.darab).toBe(126)
    expect(sorok.find((s) => s.id === "vilagitas")?.nev).toBe("Világítás")
  })

  it("a category without a handle or without products is skipped, not shown as a dead row", () => {
    const sorok = oszlopSorok(
      [
        ...gyokerek,
        { id: "nincs-handle", name: "Névtelen", rank: 9 },
        kat("nulla", "Nulla", 9),
      ],
      SZAMOK({ ...Object.fromEntries(szamok), "nincs-handle": 5, nulla: 0 }),
    )
    expect(sorok.map((s) => s.id)).not.toContain("nincs-handle")
    expect(sorok.map((s) => s.id)).not.toContain("nulla")
  })

  it("stops at the limit and never repeats a category", () => {
    const sok = Array.from({ length: 20 }, (_, i) => kat(`k${i}`, `K${i}`, i))
    const m = new Map(sok.map((k) => [k.id, 1] as const))
    expect(oszlopSorok(sok, m)).toHaveLength(11)
    expect(oszlopSorok(sok, m, new Map(), 4)).toHaveLength(4)
    const ketszer = oszlopSorok(
      [
        kat("termekek", "Termékek", 0, [kat("halak", "Halak", 1)]),
        kat("halak", "Halak", 2),
      ],
      SZAMOK({ halak: 3 }),
    )
    expect(ketszer.map((s) => s.id)).toEqual(["halak"])
  })

  it("without the container the roots alone make the column", () => {
    expect(
      oszlopSorok([kat("halak", "Halak", 1)], SZAMOK({ halak: 3 })).map(
        (s) => s.id,
      ),
    ).toEqual(["halak"])
  })
})
