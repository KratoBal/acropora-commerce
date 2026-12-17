import { describe, expect, it } from "vitest"

import {
  SZALLITAS_ELOVAL_KULCS,
  mentElovalasztast,
  olvasElovalasztast,
  torolElovalasztast,
} from "./szallitas-eloval"

const tarolo = () => {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  }
}

/**
 * A KOSARBAN VALASZTOTT SZALLITASI MOD ELOVALASZTASA: csak ehhez a kosarhoz, csendben hibatur. MI PIROSIT: ha egy MASIK kosar elovalasztasat olvassuk; ha a torles nem torol; ha egy hibas / idegen tartalom kivetelt dob vagy
 * ertéket ad; ha a tarolo hibaja (privat ablak) kivetelkent kijut.
 */
describe("a szallitasi mod elovalasztasa", () => {
  it("round trip on the same cart", () => {
    const t = tarolo()
    mentElovalasztast(t, "cart_1", "so_foxpost", "t1")
    expect(olvasElovalasztast(t, "cart_1", "t1")).toBe("so_foxpost")
  })

  it("another cart's choice is not read", () => {
    const t = tarolo()
    mentElovalasztast(t, "cart_1", "so_foxpost", "t1")
    expect(olvasElovalasztast(t, "cart_2", "t1")).toBeNull()
  })

  it("delete removes it", () => {
    const t = tarolo()
    mentElovalasztast(t, "cart_1", "so_foxpost", "t1")
    torolElovalasztast(t)
    expect(olvasElovalasztast(t, "cart_1", "t1")).toBeNull()
  })

  it("garbage or a wrong shape reads as none and never throws", () => {
    const t = tarolo()
    t.setItem(SZALLITAS_ELOVAL_KULCS, "nem json")
    expect(olvasElovalasztast(t, "cart_1", "t1")).toBeNull()
    t.setItem(
      SZALLITAS_ELOVAL_KULCS,
      JSON.stringify({ kosar: "cart_1", opcio: 5 }),
    )
    expect(olvasElovalasztast(t, "cart_1", "t1")).toBeNull()
  })

  it("a throwing storage is silent (private window)", () => {
    const rossz = {
      getItem: () => {
        throw new Error("tiltott")
      },
      setItem: () => {
        throw new Error("tiltott")
      },
      removeItem: () => {
        throw new Error("tiltott")
      },
    }
    expect(() => mentElovalasztast(rossz, "c", "o", "t1")).not.toThrow()
    expect(olvasElovalasztast(rossz, "c", "t1")).toBeNull()
    expect(() => torolElovalasztast(rossz)).not.toThrow()
  })

  // acrobot 75794: egy torles + uj termek utan a korabbi elovalasztas nem szolhat az uj kosarra
  it("a preselection does not carry over to a cart whose items changed", () => {
    const t = tarolo()
    mentElovalasztast(t, "cart_1", "so_fox", "li_a:1")
    expect(olvasElovalasztast(t, "cart_1", "li_a:1")).toBe("so_fox")
    expect(olvasElovalasztast(t, "cart_1", "li_b:1")).toBeNull()
  })
})
