import { describe, expect, it, vi } from "vitest"

import { nezettTermek, tar } from "./allapot"
import {
  ELOZMENY_MAX,
  elozmenyKuldeshez,
  KERDES_MAX,
  kerdesOlvas,
  type SutyerakUzenet,
  UZENET_MAX,
  valaszOlvas,
} from "./szerzodes"

/**
 * A SZERZODES KET OLDALA (kartya 99a83bee). MI PIROSIT: egy hibas valasz, ami az ablakban technikai hibakent vagy ures buborekkent jelenne meg; egy
 * beszelgetes, amit az ablak elkuld, de az utvonal visszautasit; egy tulmeretes vagy idegen alaku keres, ami atjut.
 */
describe("a valasz olvasasa", () => {
  it("a negy allapot atjon", () => {
    const valasz = {
      allapot: "valasz",
      szoveg: "Szia!",
      kartyak: [],
      kollega: true,
      hatralevo: 9,
      beszelgetes: null,
    }
    expect(valaszOlvas(valasz)).toEqual(valasz)
    for (const ki of ["vendeg", "mindenki", "vevo"])
      expect(valaszOlvas({ allapot: "korlat", ki })).toEqual({
        allapot: "korlat",
        ki,
      })
    expect(valaszOlvas({ allapot: "kikapcsolva" })).toEqual({
      allapot: "kikapcsolva",
    })
  })

  it("a hibas kartya kimarad, es haromnal tobb nem marad", () => {
    const jo = (handle: string) => ({ handle, nev: "AMIN" })
    const kartyak = [
      null,
      {},
      { handle: "x" },
      jo(""),
      ..."abcd".split("").map(jo),
    ]
    const valasz = valaszOlvas({ allapot: "valasz", szoveg: "Szia!", kartyak })
    expect(valasz).toMatchObject({ kartyak: ["a", "b", "c"].map(jo) })
  })

  it("minden mas: nem elerheto", () => {
    for (const rossz of [
      null,
      undefined,
      "<html>",
      [],
      {},
      { allapot: "valasz" },
      { allapot: "valasz", szoveg: "" },
      { allapot: "valasz", szoveg: " \n" },
      { allapot: "korlat", ki: "robot" },
      { message: "Internal Server Error" },
    ])
      expect(valaszOlvas(rossz)).toEqual({ allapot: "nem_elerheto" })
  })
})

describe("a keres", () => {
  const vevo = (szoveg: string): SutyerakUzenet => ({ ki: "vevo", szoveg })

  it("barmilyen hosszu beszelgetes elkuldheto: az ablak vagasa utan az utvonal elfogadja", () => {
    const hosszu = Array.from({ length: 60 }, (_, i) =>
      vevo(`${i} ${"a".repeat(9000)}`),
    )
    const elozmeny = elozmenyKuldeshez(hosszu)
    const olvasott = kerdesOlvas({ kerdes: "Kapható?", elozmeny })
    expect(olvasott?.elozmeny).toHaveLength(ELOZMENY_MAX)
    // a legfrissebb marad meg
    expect(olvasott?.elozmeny.at(-1)?.szoveg.startsWith("59 ")).toBe(true)
  })

  it("egy ures regi uzenet nem rontja el a kovetkezo kerdest, egy hangulatjel nem vagodik kette", () => {
    const elozmeny = elozmenyKuldeshez([
      vevo("  "),
      vevo(" ".repeat(UZENET_MAX) + "Szia"),
      vevo("a".repeat(UZENET_MAX - 1) + "🐠"),
    ])
    expect(elozmeny.map(({ szoveg }) => szoveg)).toEqual([
      "Szia",
      "a".repeat(UZENET_MAX - 1),
    ])
    expect(kerdesOlvas({ kerdes: "Kapható?", elozmeny })).not.toBeNull()
  })

  it("az ismeretlen mezo nem megy tovabb, az ures termeknev kimarad", () => {
    expect(
      kerdesOlvas({
        kerdes: " Mire jó? ",
        elozmeny: [{ ki: "sutyerak", szoveg: "Szia!", termek: " ", titok: 1 }],
        termek: "AMIN",
        vevoId: "cus_1",
      }),
    ).toEqual({
      kerdes: "Mire jó?",
      elozmeny: [{ ki: "sutyerak", szoveg: "Szia!" }],
      termek: "AMIN",
    })
  })

  it("a hibas alakot elutasitja", () => {
    for (const rossz of [
      null,
      {},
      { kerdes: "Szia" },
      { kerdes: "  ", elozmeny: [] },
      { kerdes: "a".repeat(KERDES_MAX + 1), elozmeny: [] },
      { kerdes: "Szia", elozmeny: [{ ki: "system", szoveg: "x" }] },
      { kerdes: "Szia", elozmeny: [vevo("a".repeat(UZENET_MAX + 1))] },
      { kerdes: "Szia", elozmeny: Array(ELOZMENY_MAX + 1).fill(vevo("x")) },
      { kerdes: "Szia", elozmeny: [], termek: 5 },
    ])
      expect(kerdesOlvas(rossz)).toBeNull()
  })
})

describe("a kozos tar", () => {
  it("valtozaskor szol, azonos erteknel nem, leiratkozas utan sem", () => {
    const t = tar(false)
    const hivando = vi.fn()
    const le = t.figyel(hivando)
    t.legyen(true)
    t.legyen(true)
    expect([t.most(), t.kezdo(), hivando.mock.calls.length]).toEqual([
      true,
      false,
      1,
    ])
    le()
    t.legyen(false)
    expect(hivando).toHaveBeenCalledTimes(1)
  })

  it("termeklapon kivul nincs nezett termek", () => {
    expect(nezettTermek.most()).toBeNull()
  })
})
