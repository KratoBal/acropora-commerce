// @vitest-environment node
import { describe, expect, it } from "vitest"

import { keresFejlec, ujVendeg, vendegSuti, vendegSutibol } from "./alairas"

/**
 * A KET ALAIRAS (kartya 99a83bee). MI PIROSIT: egy vendeg, aki maga ir maganak uj azonositot; egy fejlec, amit a hatter nem fogad el. A rogzitett ertek UGYANAZ, mint a
 * hatter tesztjeben (`storefront-signature.unit.spec.ts`): ha az egyik oldal valtozik, a masik tesztje nem, ezert a kettot egyutt kell atirni.
 */
describe("a hatternek kuldott fejlec", () => {
  it("pontosan ez az ertek, amit a hatter tesztje is elfogad", () => {
    expect(
      keresFejlec(
        "proba-titok",
        "a".repeat(32),
        "b".repeat(32),
        1_800_000_000_999,
      ),
    ).toBe(
      `1800000000.${"a".repeat(32)}.${"b".repeat(32)}.821cdb71548b5497e6aea57cfeda433cc99c3767482ca258d62af26c36719f65`,
    )
  })
})

describe("a vendeg sutije", () => {
  it("a sajatunkat elfogadja, mast nem", () => {
    const vendeg = ujVendeg()
    const suti = vendegSuti("titok", vendeg)
    expect(vendegSutibol("titok", suti)).toBe(vendeg)
    for (const rossz of [
      undefined,
      "",
      vendeg,
      `${ujVendeg()}.${suti.split(".")[1]}`,
      suti.slice(0, -1),
      `${suti}.x`,
      vendegSuti("masik", vendeg),
    ])
      expect(vendegSutibol("titok", rossz)).toBeNull()
  })
})
