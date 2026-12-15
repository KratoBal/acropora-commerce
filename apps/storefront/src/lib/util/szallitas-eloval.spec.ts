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
    mentElovalasztast(t, "cart_1", "so_foxpost")
    expect(olvasElovalasztast(t, "cart_1")).toBe("so_foxpost")
  })

  it("another cart's choice is not read", () => {
    const t = tarolo()
    mentElovalasztast(t, "cart_1", "so_foxpost")
    expect(olvasElovalasztast(t, "cart_2")).toBeNull()
  })

  it("delete removes it", () => {
    const t = tarolo()
    mentElovalasztast(t, "cart_1", "so_foxpost")
    torolElovalasztast(t)
    expect(olvasElovalasztast(t, "cart_1")).toBeNull()
  })

  it("garbage or a wrong shape reads as none and never throws", () => {
    const t = tarolo()
    t.setItem(SZALLITAS_ELOVAL_KULCS, "nem json")
    expect(olvasElovalasztast(t, "cart_1")).toBeNull()
    t.setItem(
      SZALLITAS_ELOVAL_KULCS,
      JSON.stringify({ kosar: "cart_1", opcio: 5 }),
    )
    expect(olvasElovalasztast(t, "cart_1")).toBeNull()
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
    expect(() => mentElovalasztast(rossz, "c", "o")).not.toThrow()
    expect(olvasElovalasztast(rossz, "c")).toBeNull()
    expect(() => torolElovalasztast(rossz)).not.toThrow()
  })
})
