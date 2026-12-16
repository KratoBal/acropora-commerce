import { describe, expect, it } from "vitest"

import { adoszamTorzs, cegAdatValaszbol, felulirhato } from "./ceg-adat"

/**
 * A CEGADAT-KERESES SEGEDEI (acrobot 75504). MI PIROSIT: ha egy elgepelt vagy felig beirt szamra hivas indulna (az ellenorzo szamjegy nem szamit); ha egy valodi szamot visszautasit; ha a bolt valaszabol felig kitoltott
 * ceg jonne (nev nelkuli vagy furcsa test); ha egy nem-talalt, nem elerheto vagy foglalt valasz talalatnak latszana; ha a vevo sajat, kezzel irt ertekere ra lehetne irni.
 */
describe("adoszamTorzs", () => {
  it("gives the core of a well-formed number, with or without dashes and spaces", () => {
    for (const ok of [
      "10773381",
      "10773381-2-44",
      "10773381244",
      "10773381 2 44",
      " 10773381-2 ",
    ])
      expect(adoszamTorzs(ok)).toBe("10773381")
  })
  it("refuses a bad check digit, a wrong shape and a non-string", () => {
    for (const rossz of [
      "10773382",
      "1077338",
      "10773381-6-44",
      "10773381-2-4",
      "abc",
      "",
      "../x",
    ])
      expect(adoszamTorzs(rossz)).toBeNull()
    for (const nem of [undefined, null, 10773381, {}])
      expect(adoszamTorzs(nem)).toBeNull()
  })
})

describe("cegAdatValaszbol", () => {
  it("a found company with its seat", () => {
    expect(
      cegAdatValaszbol({
        status: "found",
        name: " Minta Kft. ",
        address: {
          postal_code: "1111",
          city: "Budapest",
          line1: "Minta utca 7.",
        },
      }),
    ).toEqual({
      status: "found",
      nev: "Minta Kft.",
      cim: { iranyitoszam: "1111", varos: "Budapest", utca: "Minta utca 7." },
    })
  })
  it("a found company without a usable seat fills the name only", () => {
    for (const address of [
      null,
      undefined,
      { postal_code: "1111", city: "", line1: "x" },
    ])
      expect(
        cegAdatValaszbol({ status: "found", name: "Minta Kft.", address }),
      ).toEqual({
        status: "found",
        nev: "Minta Kft.",
        cim: null,
      })
  })
  it("anything else is nincs", () => {
    for (const valasz of [
      { status: "not_found" },
      { status: "unknown" },
      { status: "unavailable" },
      { status: "busy" },
      { status: "found" },
      { status: "found", name: "  " },
      null,
      undefined,
      "x",
    ])
      expect(cegAdatValaszbol(valasz)).toEqual({ status: "nincs" })
  })
})

describe("felulirhato", () => {
  it("an empty field or the one we filled may be written over; the visitor's own value never", () => {
    expect(felulirhato("", undefined)).toBe(true)
    expect(felulirhato("   ", undefined)).toBe(true)
    expect(felulirhato(undefined, undefined)).toBe(true)
    expect(felulirhato("Minta Kft.", "Minta Kft.")).toBe(true)
    expect(felulirhato("Minta Kft. (javított)", "Minta Kft.")).toBe(false)
    expect(felulirhato("Saját Bt.", undefined)).toBe(false)
  })
})
