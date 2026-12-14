import { describe, expect, it } from "vitest"

import { translator } from "@lib/i18n/dictionary"

import { hibaSzoveg } from "./penztar-hiba"

/**
 * A HIBA SZOVEGE A LAP NYELVEN, HELYORZOKKAL (barracuda 72526: a foglalt darab neve a leadas hibajaban). MI PIROSIT: ha a kulcs mellett a parameterek nem jutnak a fordito
 * `t`-hez (a `{title}` kiirva maradna); ha kulcs nelkul nem a magyar tartalek mondat allna; ha a kulcs es a parameter nelkul hibat dobna.
 */
describe("hibaSzoveg", () => {
  const hu = translator("hu")
  const en = translator("en")

  it("passes the placeholders to the translator, in both languages", () => {
    const eredmeny = {
      uzenet: "tartalek",
      kod: "checkoutPayment.errPieceHeldNamed" as const,
      parameterek: { title: "Tubastrea" },
    }
    expect(hibaSzoveg(hu, eredmeny)).toMatch(/^Tubastrea: ezt a darabot/)
    expect(hibaSzoveg(en, eredmeny)).toMatch(
      /^Tubastrea: another cart is holding/,
    )
  })

  it("without parameters the key's plain sentence; without a key the Hungarian fallback", () => {
    expect(
      hibaSzoveg(hu, {
        uzenet: "tartalek",
        kod: "checkoutPayment.errPieceHeld",
      }),
    ).toMatch(/^Ezt a darabot közben/)
    expect(hibaSzoveg(hu, { uzenet: "tartalek" })).toBe("tartalek")
  })
})
