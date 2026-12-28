// @vitest-environment node
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

/**
 * A BETU-ELOTOLTES (FE-7, commerce-audit-p0 T1, majd a 2026-12-28-i meres). A `next/font` alapbol
 * minden lapon elotolti a betut. A Newsreader normal fajlja (192 KB) 2026-10-27 es 12-28 kozott
 * elotoltodott, mert a REGI kezdolap hero H1-je viselte. A mai (A v2) megjelenesben csak az
 * ajandekkartya-lap cimsora viseli, az elotoltes megis minden lapon lehozta: mobilon a fo tartalom
 * elotoltessel 2,6 s, nelkule 1,7 s (kezdolap es termek; nautilus, 2026-12-28), ezert NEM toltodik elo.
 * A DOLT fajl (220 KB) sem: az csak a velemenyek idezetein all, a regi kezdolap aljan, es a
 * `preload` hivasonkent, nem fajlonkent all, ezert kulon `localFont` hivas.
 *
 * A layoutot a stilus-importjai miatt a teszt nem tudja betolteni, ezert a
 * KODJAT olvassa, a kommentek nelkul (egy kommentben allo `preload: false` ne
 * szamitson), ugyanugy, mint a `styles/betu-lancok.spec.ts`.
 *
 * MI PIROSIT: ha a normal Newsreader ujra elotoltodne; ha a dolt
 * ujra elotoltodne, vagy egy hivasban allna a normallal (a `src`-tombbol minden
 * fajl elotoltodne); ha egy fo betu (a fejlec es a torzs betuje) elvesztene az
 * elotoltest.
 */
const kod = readFileSync(join(__dirname, "layout.tsx"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "")

/** Egy `localFont({...})` hivas szovege a valtozo-neve alapjan. */
function betuHivas(valtozo: string): string {
  const hivasok = kod.split(/localFont\(/).slice(1)
  const talalat = hivasok.find((h) => h.includes(`variable: "${valtozo}"`))
  if (!talalat) throw new Error(`nincs localFont hivas ezzel: ${valtozo}`)
  return talalat
}

describe("a kirakat betűinek előtöltése", () => {
  it("a normál Newsreadert NEM tölti elő: a mai megjelenésben egyetlen címsor viseli, az előtöltés minden lapot lassít", () => {
    const hivas = betuHivas("--terv-betu-kiemelt")
    expect(hivas).toMatch(/preload:\s*false/)
    expect(hivas).toContain("./betuk/newsreader.woff2")
  })

  it("a dőlt Newsreadert külön hívásban tartja, és nem tölti elő", () => {
    const hivas = betuHivas("--terv-betu-kiemelt-dolt")
    expect(hivas).toMatch(/preload:\s*false/)
    expect(hivas).toContain("./betuk/newsreader-italic.woff2")
    // a normal hivasban nem allhat a dolt fajl: a `src`-tombbol mindkettot elotoltene
    expect(betuHivas("--terv-betu-kiemelt")).not.toContain("italic")
  })

  it("a dőlt szöveget a stíluslap a dőlt családra köti", () => {
    // a ket hivas ket csaladnevet ad: e nelkul a velemenyek idezete a normal
    // betubol SZINTETIZALT doltet kapna, es semmi nem szolna
    const css = readFileSync(
      join(__dirname, "..", "styles", "globals.css"),
      "utf8",
    )
    expect(css).toMatch(
      /\.font-kiemelt\.italic\s*\{[^}]*var\(--terv-betu-kiemelt-dolt\)/,
    )
  })

  it("a bolt keretének fő betűjét (Hanken Grotesk) előtölti", () => {
    expect(betuHivas("--acr-font-hanken")).not.toMatch(/preload:\s*false/)
  })

  it("a Space Groteszet és a JetBrains Mono-t NEM tölti elő: csak a sötét terméklap és a kosár viseli (audit T2)", () => {
    // a vilagos vilagban a lancok a Hankenre mutatnak (acropora-tokens.css),
    // tehat e ket betu elotoltese minden lapon az LCP-erőforrással versenyez
    for (const betu of ["--terv-betu-fo", "--terv-betu-mono"])
      expect(betuHivas(betu), betu).toMatch(/preload:\s*false/)
    const tokenek = readFileSync(
      join(__dirname, "..", "styles", "acropora-tokens.css"),
      "utf8",
    )
    expect(tokenek).toMatch(/--terv-betu-fo-lanc:\s*var\(--acr-font-hanken\)/)
    expect(tokenek).toMatch(/--terv-betu-mono-lanc:\s*var\(--acr-font-hanken\)/)
  })
})
