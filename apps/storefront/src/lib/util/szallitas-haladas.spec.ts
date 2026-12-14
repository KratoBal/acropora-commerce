import { describe, expect, it } from "vitest"

import {
  ingyenesSzerepek,
  legalacsonyabbHatar,
  szallitasHaladas,
} from "./szallitas-haladas"

const fox = { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 } as const
const gls = {
  role: "GLS_NORMAL",
  amount_huf: 3500,
  free_from_huf: 50000,
} as const
const nehez = {
  role: "GLS_HEAVY",
  amount_huf: 4500,
  free_from_huf: null,
} as const

/**
 * A KOSAR INGYENES SZALLITASI SAVJA (A v2), FUTARONKENT. MI PIROSIT: ha a mar elert hatar tovabb feltetelkent latszana (Balazs kosara, 2026-12-14: 126 000 Ft-nal a GLS
 * "50 000 felett" volt); ha a sav nem a KOVETKEZO meg el nem ert hatarra mutatna; ha a hianyzo osszeg nem felfele kerekitett kulonbseg lenne; ha minden hatar elerese utan
 * hianyt mutatna; ha a hatar nelkuli (nehez) sor vagy az ures lista savot adna; ha a hataron levo osszeg nem szamitana elertnek, vagy egy forinttal alatta igen.
 */
describe("szallitasHaladas", () => {
  it("under every limit: nothing reached, the bar runs to the lowest, the other limit is named", () => {
    const h = szallitasHaladas([gls, fox, nehez], 12500)!
    expect(h.elertek).toEqual([])
    expect(h.kovetkezo!.sor.role).toBe("FOXPOST")
    expect(h.kovetkezo!.hianyzik).toBe(17500)
    expect(h.kovetkezo!.szazalek).toBe(41)
    expect(h.tovabbiak.map((s) => s.role)).toEqual(["GLS_NORMAL"])
  })

  it("between the limits: the lower carrier is reached (free), the bar runs to the next", () => {
    const h = szallitasHaladas([gls, fox], 36000)!
    expect(h.elertek.map((s) => s.role)).toEqual(["FOXPOST"])
    expect(h.kovetkezo!.sor.role).toBe("GLS_NORMAL")
    expect(h.kovetkezo!.hianyzik).toBe(14000)
    expect(h.kovetkezo!.szazalek).toBe(72)
    expect(h.tovabbiak).toEqual([])
  })

  it("over every limit (the 126 000 Ft cart): all reached, no next, nothing missing", () => {
    const h = szallitasHaladas([gls, fox, nehez], 126000)!
    expect(h.elertek.map((s) => s.role)).toEqual(["FOXPOST", "GLS_NORMAL"])
    expect(h.kovetkezo).toBeNull()
    expect(h.tovabbiak).toEqual([])
  })

  it("at the limit it is reached; one forint under it is not", () => {
    expect(szallitasHaladas([fox], 30000)!.elertek).toHaveLength(1)
    const h = szallitasHaladas([fox], 29999)!
    expect(h.elertek).toEqual([])
    expect(h.kovetkezo!.hianyzik).toBe(1)
  })

  it("no bar without a threshold, without lines or without a positive total", () => {
    expect(szallitasHaladas([nehez], 5000)).toBeNull()
    expect(szallitasHaladas([], 5000)).toBeNull()
    expect(szallitasHaladas(null, 5000)).toBeNull()
    expect(szallitasHaladas([fox], 0)).toBeNull()
    expect(szallitasHaladas([fox], Number.NaN)).toBeNull()
  })
})

/**
 * A DOBOZ SORAI: MELYIK SZEREP INGYENES. MI PIROSIT: ha egy el nem ert hatar ingyenesnek latszana; ha a hatar nelkuli (nehez) szerep ingyenes lenne; ha hianyzo valasz vagy
 * osszeg valamit ingyenesnek allitana.
 */
describe("ingyenesSzerepek", () => {
  it("the roles whose limit the total has reached, and only those", () => {
    expect(Array.from(ingyenesSzerepek([fox, gls, nehez], 36000))).toEqual([
      "FOXPOST",
    ])
    expect(
      Array.from(ingyenesSzerepek([fox, gls, nehez], 126000)).sort(),
    ).toEqual(["FOXPOST", "GLS_NORMAL"])
    expect(Array.from(ingyenesSzerepek([fox, gls], 29999))).toEqual([])
  })
  it("nothing is free without an answer or a total", () => {
    expect(ingyenesSzerepek(null, 126000).size).toBe(0)
    expect(ingyenesSzerepek([fox], null).size).toBe(0)
    expect(ingyenesSzerepek([fox], Number.NaN).size).toBe(0)
  })
})

/**
 * A FEJLEC CSIKJANAK HATARA: a legalacsonyabb ingyenes-szallitasi hatar es a futarja. MI PIROSIT: ha nem a legalacsonyabbat valasztana (a csik egy dragabb futar hatarat allitana "az" ingyenes hatarnak); ha a hatar nelkuli (nehez) sor
 * vagy az ures/hianyzo lista hatart adna.
 */
describe("legalacsonyabbHatar", () => {
  it("the lowest threshold with its carrier, whatever the order", () => {
    expect(legalacsonyabbHatar([gls, fox, nehez])?.role).toBe("FOXPOST")
    expect(legalacsonyabbHatar([fox, gls])?.free_from_huf).toBe(30000)
  })
  it("null without a threshold, without lines, without an answer", () => {
    expect(legalacsonyabbHatar([nehez])).toBeNull()
    expect(legalacsonyabbHatar([])).toBeNull()
    expect(legalacsonyabbHatar(null)).toBeNull()
  })
})
