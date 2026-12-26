import { describe, expect, it } from "vitest"

import {
  alairtMegtekintesSuti,
  bovitettMegtekintesSuti,
  megtekinthetoRendelesek,
  sutiPar,
} from "./rendeles-megtekintes"

/*
  A KESOBB LETREJOTT BOLTI RENDELES A SUTIBE (a4be01b3). MI PIROSIT: a bovites
  uj idot ad; idegen vagy lejart sutibol sutit csinal; a sorrend felcserelodik
  (a bolti kerulne a kiszallitott helyere).
*/
const KULCS = "proba-titok-nem-valodi"
const MOST = new Date("2026-12-26T12:00:00Z")
const kesobb = (perc: number) => new Date(MOST.getTime() + perc * 60_000)
const suti = () => alairtMegtekintesSuti(["order_A"], MOST, KULCS)!

describe("bovitettMegtekintesSuti", () => {
  it("hozzáteszi a bolti rendelést, a régi lejárattal", () => {
    const uj = bovitettMegtekintesSuti(
      suti(),
      "order_A",
      "order_B",
      kesobb(45),
      KULCS,
    )!
    expect(uj.maxAge).toBe(15 * 60)
    expect(uj.ertek.split(".")[0]).toBe(suti().split(".")[0])
    expect(megtekinthetoRendelesek(uj.ertek, kesobb(45), KULCS)).toEqual([
      "order_A",
      "order_B",
    ])
    expect(sutiPar(uj.ertek, "order_A", kesobb(45), KULCS)).toEqual({
      id: "order_B",
      bolti: true,
    })
    expect(megtekinthetoRendelesek(uj.ertek, kesobb(61), KULCS)).toEqual([])
  })

  it.each([
    ["lejárt süti", suti(), "order_A", "order_B", kesobb(61)],
    ["idegen rendelés", suti(), "order_X", "order_B", MOST],
    ["már benne van", suti(), "order_A", "order_A", MOST],
    ["rossz azonosító", suti(), "order_A", "a,b", MOST],
    ["nincs süti", undefined, "order_A", "order_B", MOST],
    ["hamis aláírás", `${suti()}0`, "order_A", "order_B", MOST],
  ])("%s: nincs bővítés", (_nev, ertek, meglevo, uj, mikor) => {
    expect(bovitettMegtekintesSuti(ertek, meglevo, uj, mikor, KULCS)).toBeNull()
  })
})
