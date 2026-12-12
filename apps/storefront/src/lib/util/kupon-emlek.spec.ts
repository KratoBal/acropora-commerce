import { describe, expect, it } from "vitest"

import {
  elesettKodok,
  emlekezettKodok,
  kodElfelejt,
  kodMegjegyez,
  ujraAlkalmazandoKodok,
} from "./kupon-emlek"

/**
 * A MEGJEGYZETT KUPONKÓD (card 2cc0fb18, 4/4). MI PIROSÍT: a kód másik kosárra is átmegy (a sikeres rendelés után a vevő új
 * kosarat kap, és a régi kupon visszajönne); egy kód kétszer kerül a listára (kis- és nagybetű mellett is); a levett kód
 * a megjegyzésben marad, és a módváltás visszahozná; a tiltott tároló kivételt dob a kosárba; az újraalkalmazás listája
 * elveszíti a kosáron lévő kódot vagy kétszer küldi.
 */
const tarolo = () => {
  const adat = new Map<string, string>()
  return {
    getItem: (k: string) => adat.get(k) ?? null,
    setItem: (k: string, v: string) => void adat.set(k, v),
  }
}

describe("a megjegyzett kuponkódok", () => {
  it("megjegyzi a kódot a kosárhoz kötve, és egy másik kosárra nem érvényes", () => {
    const t = tarolo()
    kodMegjegyez(t, "cart-1", "TESZT-FOX")
    expect(emlekezettKodok(t, "cart-1")).toEqual(["TESZT-FOX"])
    expect(emlekezettKodok(t, "cart-2")).toEqual([])
  })

  it("ugyanazt a kódot nem jegyzi meg kétszer, a kis- és nagybetű nem számít", () => {
    const t = tarolo()
    kodMegjegyez(t, "cart-1", "TESZT-FOX")
    kodMegjegyez(t, "cart-1", " teszt-fox ")
    expect(emlekezettKodok(t, "cart-1")).toEqual(["TESZT-FOX"])
  })

  it("a levett kódot elfelejti, a többit megtartja", () => {
    const t = tarolo()
    kodMegjegyez(t, "cart-1", "A")
    kodMegjegyez(t, "cart-1", "B")
    kodElfelejt(t, "cart-1", "a")
    expect(emlekezettKodok(t, "cart-1")).toEqual(["B"])
  })

  it("a tiltott vagy hibás tároló nem dob, és nem ad vissza kódot", () => {
    const rossz = {
      getItem: () => {
        throw new Error("tiltott")
      },
      setItem: () => {
        throw new Error("tiltott")
      },
    }
    expect(() => kodMegjegyez(rossz, "c", "A")).not.toThrow()
    expect(emlekezettKodok(rossz, "c")).toEqual([])
    expect(emlekezettKodok(undefined, "c")).toEqual([])
    const sorult = { getItem: () => "nem json", setItem: () => undefined }
    expect(emlekezettKodok(sorult, "c")).toEqual([])
  })
})

describe("az újraalkalmazás kódlistája", () => {
  it("a kosáron lévők maradnak, a megjegyzettek közül a hiányzók kerülnek utánuk, kétszer semmi", () => {
    expect(ujraAlkalmazandoKodok(["A", "B"], ["b", "C", "c"])).toEqual([
      "A",
      "B",
      "C",
    ])
    expect(ujraAlkalmazandoKodok([], ["X"])).toEqual(["X"])
    expect(ujraAlkalmazandoKodok(["A"], [])).toEqual(["A"])
  })

  it("az elesett kódok: amit kértünk, de a válasz nem hoz, kis- és nagybetű nélkül", () => {
    expect(elesettKodok(["TESZT-FOX", "B"], ["teszt-fox"])).toEqual(["B"])
    expect(elesettKodok(["A"], ["A"])).toEqual([])
    expect(elesettKodok(["A"], [])).toEqual(["A"])
  })
})
