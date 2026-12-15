import { describe, expect, it } from "vitest"

import { modKartya } from "./szallitasi-sor"

/**
 * A SZALLITASI MOD SORA AZ A v2 KAPCSOLO MOGOTT (Picasso 72867). MI PIROSIT: ha a kapcsolo nelkuli sor valtozna (a sargarez kijeloles); ha az A v2 sor nem lekerekitett, nem a mezo-keretet kapja; ha a kijelolt sor
 * nem a tinta keret (a narancs csak a fo muvelet); ha a kijeloles a sor MERETET valtoztatna (nem lehet `border-2`: belso arnyek viszi a vastagitast); ha a fokusz-gyuru hianyzik.
 */
describe("modKartya", () => {
  it("without the switch: the old square row, heritage border when chosen", () => {
    const sor = modKartya(false, true).split(" ")
    expect(sor).toContain("border-acr-heritage")
    expect(modKartya(false, false).split(" ")).toContain("border-acr-line")
    expect(sor).not.toContain("rounded-[var(--r-btn)]")
  })

  it("with the switch: rounded, field border; chosen = ink border plus an inset ring, same box size", () => {
    const nem = modKartya(true, false).split(" ")
    for (const o of [
      "rounded-[var(--r-btn)]",
      "border",
      "border-tk-field",
      "hover:border-tk-field-hover",
      "focus-within:outline-[3px]",
    ])
      expect(nem).toContain(o)
    const igen = modKartya(true, true).split(" ")
    expect(igen).toContain("border-tk-ink")
    expect(igen).toContain("shadow-[inset_0_0_0_1px_var(--ink)]")
    expect(igen).not.toContain("border-2")
    expect(igen).not.toContain("border-tk-field")
    expect(igen.join(" ")).not.toMatch(/heritage|acr-/)
  })
})
