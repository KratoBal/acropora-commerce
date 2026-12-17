import { afterEach, describe, expect, it } from "vitest"

import {
  bongeszoTarolo,
  megerositettMod,
  mentMegerositest,
  olvasMegerositest,
  SZALLITAS_MEGEROSITES_KULCS,
  torolMegerositesMemoriat,
} from "./szallitas-megerosites"

const tarolo = () => {
  const m = new Map<string, string>()
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  }
}

/**
 * A SZALLITASI MOD MEGEROSITESE (acrobot 75523/75530). MI PIROSIT: ha egy MASIK kosar megerositese ervenyes lenne ezen a kosaron; ha a kosarban allo, de nem megerositett mod valasztottnak szamitana
 * (ez maga a hiba: a vevo nem valasztott, a fizetesi lepesen mar allt egy mod); ha a megerositett mod mas, mint a kosarban allo (a kosar modja kozben valtozott); ha egy hibas vagy tiltott tarolo kivetelt dobna
 * a penztarban a "nincs megerosites" helyett.
 */
afterEach(() => torolMegerositesMemoriat())

describe("a szállítási mód megerősítése", () => {
  it("only the confirmed option of THIS cart counts, and only while the cart still holds it", () => {
    const t = tarolo()
    expect(megerositettMod(t, "cart_1", "so_gls", "t1")).toBeNull()
    mentMegerositest(t, "cart_1", "so_gls", "t1")
    expect(olvasMegerositest(t, "cart_1", "t1")).toBe("so_gls")
    expect(megerositettMod(t, "cart_1", "so_gls", "t1")).toBe("so_gls")
    // a method sitting in the cart that the visitor never chose
    expect(megerositettMod(t, "cart_1", "so_foxpost", "t1")).toBeNull()
    // another cart
    expect(megerositettMod(t, "cart_2", "so_gls", "t1")).toBeNull()
    // no method in the cart at all
    expect(megerositettMod(t, "cart_1", null, "t1")).toBeNull()
    expect(megerositettMod(t, "cart_1", undefined, "t1")).toBeNull()
  })

  it("odd stored values and a broken store are none, never an exception", () => {
    const t = tarolo()
    for (const nyers of [
      "nem json",
      "{}",
      JSON.stringify({ kosar: "cart_1" }),
      JSON.stringify({ kosar: "cart_1", opcio: 5 }),
      JSON.stringify({ kosar: "cart_1", opcio: "" }),
    ]) {
      t.m.set(SZALLITAS_MEGEROSITES_KULCS, nyers)
      expect(olvasMegerositest(t, "cart_1", "t1")).toBeNull()
    }
    const rossz = {
      getItem: () => {
        throw new Error("tiltott")
      },
      setItem: () => {
        throw new Error("tiltott")
      },
      removeItem: () => {},
    }
    expect(olvasMegerositest(rossz, "cart_1", "t1")).toBeNull()
    expect(() =>
      mentMegerositest(rossz, "cart_1", "so_gls", "t1"),
    ).not.toThrow()
  })
})

/**
 * A TARTALEK, HA A BONGESZO A WEBHELY-ADATOT TILTJA (barracuda 75553: a getItem es a setItem dob, a megerosites sehova nem irodna, es a fizetesi lepes ujra meg ujra visszadobna a szallitasira: vasarlas nem lehetseges). MI PIROSIT:
 * ha tarolo-hibanal a megerosites elvesz; ha a memoria-tartalek egy MASIK kosarra vagy opciora is ervenyes; ha a memoria mukodo taroloval is irna (egy teszt egy masik teszt allapotat orokolne); ha mar a `window.sessionStorage`
 * elerese dob, es az a megerosites kivetelt dobna a penztarban.
 */
describe("a megerősítés tartaléka tiltott böngésző-tárolónál", () => {
  const dobo = {
    getItem: () => {
      throw new Error("tiltott")
    },
    setItem: () => {
      throw new Error("tiltott")
    },
    removeItem: () => {},
  }

  it("with a throwing store the confirmation lives in memory, for this cart and this option only", () => {
    mentMegerositest(dobo, "cart_1", "so_gls", "t1")
    expect(olvasMegerositest(dobo, "cart_1", "t1")).toBe("so_gls")
    expect(megerositettMod(dobo, "cart_1", "so_gls", "t1")).toBe("so_gls")
    expect(megerositettMod(dobo, "cart_1", "so_masik", "t1")).toBeNull()
    expect(megerositettMod(dobo, "cart_2", "so_gls", "t1")).toBeNull()
  })

  it("with a working store nothing goes to memory (a state does not leak from one store to another)", () => {
    const t = tarolo()
    mentMegerositest(t, "cart_1", "so_gls", "t1")
    expect(olvasMegerositest(dobo, "cart_1", "t1")).toBeNull()
  })

  it("a working store's own value wins; a store that holds nothing falls back to the memory", () => {
    mentMegerositest(dobo, "cart_1", "so_memoria", "t1")
    const t = tarolo()
    expect(olvasMegerositest(t, "cart_1", "t1")).toBe("so_memoria")
    mentMegerositest(t, "cart_1", "so_tarolo", "t1")
    expect(olvasMegerositest(t, "cart_1", "t1")).toBe("so_tarolo")
  })

  it("when even reaching window.sessionStorage throws, the accessor is a store that throws, and the memory serves", () => {
    const eredeti = Object.getOwnPropertyDescriptor(window, "sessionStorage")!
    Object.defineProperty(window, "sessionStorage", {
      configurable: true,
      get() {
        throw new Error("SecurityError")
      },
    })
    try {
      const t = bongeszoTarolo()
      expect(() => mentMegerositest(t, "cart_1", "so_gls", "t1")).not.toThrow()
      expect(megerositettMod(t, "cart_1", "so_gls", "t1")).toBe("so_gls")
    } finally {
      Object.defineProperty(window, "sessionStorage", eredeti)
    }
  })

  /*
    A KOSAR VALTOZASA (acrobot 75794: torles + uj termek utan a Foxpost ujra ki volt jelolve). A megerosites a kosar TARTALMAHOZ kotott. MI PIROSIT: ha egy masik tartalmu kosaron a korabbi valasztas
    megerositettnek szamit (a taroloban ES a memoria-tartalekban is).
  */
  it("a confirmation does not carry over to a cart whose items changed", () => {
    const t = tarolo()
    mentMegerositest(t, "cart_1", "so_gls", "li_a:1")
    expect(megerositettMod(t, "cart_1", "so_gls", "li_a:1")).toBe("so_gls")
    expect(megerositettMod(t, "cart_1", "so_gls", "li_b:1")).toBeNull()
    expect(olvasMegerositest(t, "cart_1", "")).toBeNull()
  })

  it("the memory fallback is bound to the items too", () => {
    const dobo = {
      getItem: () => {
        throw new Error("tiltott")
      },
      setItem: () => {
        throw new Error("tiltott")
      },
      removeItem: () => {},
    }
    mentMegerositest(dobo, "cart_1", "so_gls", "li_a:1")
    expect(megerositettMod(dobo, "cart_1", "so_gls", "li_a:1")).toBe("so_gls")
    expect(megerositettMod(dobo, "cart_1", "so_gls", "li_b:1")).toBeNull()
  })

  it("an old entry without items counts for nothing", () => {
    const t = tarolo()
    t.setItem(
      SZALLITAS_MEGEROSITES_KULCS,
      JSON.stringify({ kosar: "cart_1", opcio: "so_gls" }),
    )
    expect(megerositettMod(t, "cart_1", "so_gls", "li_a:1")).toBeNull()
  })
})
