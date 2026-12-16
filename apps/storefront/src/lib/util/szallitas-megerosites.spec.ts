import { describe, expect, it } from "vitest"

import {
  megerositettMod,
  mentMegerositest,
  olvasMegerositest,
  SZALLITAS_MEGEROSITES_KULCS,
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
describe("a szállítási mód megerősítése", () => {
  it("only the confirmed option of THIS cart counts, and only while the cart still holds it", () => {
    const t = tarolo()
    expect(megerositettMod(t, "cart_1", "so_gls")).toBeNull()
    mentMegerositest(t, "cart_1", "so_gls")
    expect(olvasMegerositest(t, "cart_1")).toBe("so_gls")
    expect(megerositettMod(t, "cart_1", "so_gls")).toBe("so_gls")
    // a method sitting in the cart that the visitor never chose
    expect(megerositettMod(t, "cart_1", "so_foxpost")).toBeNull()
    // another cart
    expect(megerositettMod(t, "cart_2", "so_gls")).toBeNull()
    // no method in the cart at all
    expect(megerositettMod(t, "cart_1", null)).toBeNull()
    expect(megerositettMod(t, "cart_1", undefined)).toBeNull()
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
      expect(olvasMegerositest(t, "cart_1")).toBeNull()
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
    expect(olvasMegerositest(rossz, "cart_1")).toBeNull()
    expect(() => mentMegerositest(rossz, "cart_1", "so_gls")).not.toThrow()
  })
})
