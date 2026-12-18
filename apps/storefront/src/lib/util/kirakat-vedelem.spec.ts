import { describe, expect, it } from "vitest"

import { egyenlo, vedelemDontes, vedelemHozzaferes } from "./kirakat-vedelem"

/*
  A KIRAKAT JELSZAVAS VEDELME (atallasi terv E5). MI PIROSIT: a vedelem a pontos "jelszo" szo nelkul bekapcsol (vagy azzal nem);
  bekapcsolva rossz vagy hianyzo hozzaferessel atenged (fail-open); egy rossz jelszo, rossz felhasznalo, csonka vagy nem Basic
  fejlec beenged; a jo hozzaferes nem enged be; a 12 jelnel rovidebb jelszo elfogadott beallitas.
*/
const basic = (s: string) => `Basic ${btoa(s)}`
const BE = {
  KIRAKAT_VEDELEM: "jelszo",
  KIRAKAT_VEDELEM_HOZZAFERES: "belso:hosszu-jelszo-42",
}

describe("a kirakat jelszavas vedelme", () => {
  it("alapbol ki: hianyzo, ures vagy nem pontos kapcsolo mellett minden kerest atenged", () => {
    for (const KIRAKAT_VEDELEM of [undefined, "", "Jelszo", "1", "true", "on"])
      expect(vedelemDontes({ ...BE, KIRAKAT_VEDELEM }, null)).toEqual({
        kind: "ki",
      })
  })

  it("bekapcsolva a jo hozzaferest beengedi, minden mast jelszot ker", () => {
    expect(vedelemDontes(BE, basic("belso:hosszu-jelszo-42"))).toEqual({
      kind: "beenged",
    })
    expect(
      vedelemDontes(BE, `basic   ${btoa("belso:hosszu-jelszo-42")}`),
    ).toEqual({ kind: "beenged" })
    for (const fejlec of [
      null,
      "",
      basic("belso:hosszu-jelszo-43"),
      basic("kulso:hosszu-jelszo-42"),
      basic("belso"),
      basic("belso:"),
      basic(":hosszu-jelszo-42"),
      "Bearer abc",
      "Basic !!!",
    ])
      expect(vedelemDontes(BE, fejlec)).toEqual({ kind: "jelszot-ker" })
  })

  it("bekapcsolva hianyzo vagy gyenge hozzaferessel LEZAR (fail-closed), nem enged at", () => {
    for (const KIRAKAT_VEDELEM_HOZZAFERES of [
      undefined,
      "",
      "nincs-kettospont",
      ":csak-jelszo-hosszu",
      "belso:rovid",
    ])
      expect(
        vedelemDontes(
          { ...BE, KIRAKAT_VEDELEM_HOZZAFERES },
          basic("belso:rovid"),
        ),
      ).toEqual({ kind: "beallitas-hiba" })
    expect(
      vedelemHozzaferes({ KIRAKAT_VEDELEM_HOZZAFERES: "a:123456789012" }),
    ).toEqual({ felhasznalo: "a", jelszo: "123456789012" })
    // a jelszoban allhat kettospont: csak az elso valaszt
    expect(
      vedelemHozzaferes({ KIRAKAT_VEDELEM_HOZZAFERES: "a:12345:6789012" }),
    ).toEqual({ felhasznalo: "a", jelszo: "12345:6789012" })
  })

  it("az osszevetes a hossz-elterest is elteresnek veszi", () => {
    expect(egyenlo("abc", "abc")).toBe(true)
    expect(egyenlo("abc", "abd")).toBe(false)
    expect(egyenlo("abc", "abcd")).toBe(false)
    expect(egyenlo("", "")).toBe(true)
    expect(egyenlo("", "a")).toBe(false)
  })
})
