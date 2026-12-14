import { describe, expect, it } from "vitest"

import { legalacsonyabbHatar, szallitasHaladas } from "./szallitas-haladas"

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
 * A KOSAR INGYENES SZALLITASI SAVJA (A v2). MI PIROSIT: ha nem a legalacsonyabb hatar adna a savot (a vevo egy dragabb futar hataran latna a hianyt); ha a hianyzo osszeg nem a hatar es az aruk osszegenek kulonbsege
 * lenne (felfele kerekitve); ha a hatar elerese utan tovabb mutatna hianyt; ha a hatar nelkuli (nehez) sor vagy az ures lista savot adna; ha a tobbi futar elveszne a sav alol; ha nulla vagy ervenytelen osszegre sav jelenne meg.
 */
describe("szallitasHaladas", () => {
  it("the bar is the carrier with the lowest threshold, the missing amount is the difference", () => {
    const h = szallitasHaladas([gls, fox, nehez], 12500)!
    expect(h.sor.role).toBe("FOXPOST")
    expect(h.eleri).toBe(false)
    expect(h.hianyzik).toBe(17500)
    expect(h.szazalek).toBe(41)
    expect(h.masok.map((s) => s.role)).toEqual(["GLS_NORMAL"])
  })

  it("at and over the threshold it is reached, nothing is missing, the bar is full", () => {
    for (const osszeg of [30000, 31000]) {
      const h = szallitasHaladas([fox, gls], osszeg)!
      expect(h.eleri).toBe(true)
      expect(h.hianyzik).toBe(0)
      expect(h.szazalek).toBe(100)
    }
    // one forint under it is not reached
    expect(szallitasHaladas([fox], 29999)!.hianyzik).toBe(1)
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
