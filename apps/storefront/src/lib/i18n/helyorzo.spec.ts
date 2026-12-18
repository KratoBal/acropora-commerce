import { describe, expect, it } from "vitest"

import { en } from "./dictionary/en"
import { hu } from "./dictionary/hu"
import { helyorzoNelkul } from "./helyorzo"

/*
  A JOGI HELYORZO NEM KERUL A VEVO ELE (atallasi terv E6). MI PIROSIT: a [KITOLTENDO: ...] vagy a [TO BE FILLED IN: ...] resz
  megmarad; a mondat helyorzo elotti resze elveszik; egy csak helyorzobol allo szoveg nem null (es egy ures sor jelenne meg);
  a szotar egy helyorzos kulcsa a segeden at is helyorzot ad.
*/
describe("helyorzoNelkul", () => {
  it("leveszi a helyorzot, a mondat tobbi resze marad", () => {
    expect(
      helyorzoNelkul(
        "Az adataidat csak a rendelés megkeresésére használjuk. [KITÖLTENDŐ: jogi ellenőrzés]",
      ),
    ).toBe("Az adataidat csak a rendelés megkeresésére használjuk.")
    expect(
      helyorzoNelkul(
        "We use your details only to find the order. [TO BE FILLED IN: legal check]",
      ),
    ).toBe("We use your details only to find the order.")
    expect(helyorzoNelkul("Sima mondat, helyőrző nélkül.")).toBe(
      "Sima mondat, helyőrző nélkül.",
    )
  })

  it("jogi allitasnal a helyorzo jelenlete az egesz sort elhagyja, kitoltve a mondat megmarad (barracuda 76488)", () => {
    expect(
      helyorzoNelkul(
        "Az adataidat csak a rendelés megkeresésére használjuk. [KITÖLTENDŐ: jogi ellenőrzés]",
        { allitas: true },
      ),
    ).toBeNull()
    expect(
      helyorzoNelkul(
        "We use your details only to find the order. [TO BE FILLED IN: legal check]",
        { allitas: true },
      ),
    ).toBeNull()
    expect(
      helyorzoNelkul("Az adataidat csak a rendelés megkeresésére használjuk.", {
        allitas: true,
      }),
    ).toBe("Az adataidat csak a rendelés megkeresésére használjuk.")
    // twice in a row the same answer: the pattern carries no state between calls
    expect(helyorzoNelkul("X [KITÖLTENDŐ: y]", { allitas: true })).toBeNull()
    expect(helyorzoNelkul("X [KITÖLTENDŐ: y]", { allitas: true })).toBeNull()
  })

  it("csak helyorzobol allo szovegre null: a sor elmarad", () => {
    expect(helyorzoNelkul("[KITÖLTENDŐ: jogi szöveg élő állatra]")).toBeNull()
    expect(
      helyorzoNelkul("  [TO BE FILLED IN: legal text for live animals]  "),
    ).toBeNull()
    expect(helyorzoNelkul("")).toBeNull()
  })

  it("a szotar minden szovegebol, mindket nyelven, a segeden at sehol nem marad helyorzo", () => {
    const levelek = (v: unknown): string[] =>
      typeof v === "string"
        ? [v]
        : v && typeof v === "object"
          ? Object.values(v).flatMap(levelek)
          : []
    const helyorzos = [...levelek(hu), ...levelek(en)].filter((s) =>
      /KITÖLTENDŐ|TO BE FILLED IN/.test(s),
    )
    // MA 4 KULCS, KET NYELVEN (murena K9, 2026-12-18): privacyNote, withdrawal.intro, withdrawal.liveAnimal, problem.liveNote.
    // Ha ez a szam NO, egy uj helyorzo kerult a szotarba: a megjelenitesi helyenek is a `helyorzoNelkul`-on at kell mennie.
    // Ha CSOKKEN, egy szoveg kitoltott: a szamot itt kell igazitani.
    expect(helyorzos).toHaveLength(8)
    for (const s of helyorzos)
      expect(helyorzoNelkul(s) ?? "").not.toMatch(
        /KITÖLTENDŐ|TO BE FILLED IN|\[|\]/,
      )
  })
})
