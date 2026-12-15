import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

/*
  AZ ERINTESI CELOK (K19, 2026-12-15): 390 px-en a morzsa, a lablec elerhetosegei, a szuro sorai es a hirlevel jelolonegyzete 44 px alatt voltak.
  MI PIROSIT: ha a CSS osztaly elveszik vagy elveszti a `pointer: coarse` feltetelt (az asztali kinezet is valtozna, a Figma-terv ellen); ha a
  `--touch` token helyett rogzitett szam all; ha egy a hat vezerlo kozul (morzsa, lablec telefon es e-mail, "osszes elolallat", szuro sor, a harom
  jelolonegyzet) elveszti az osztalyt.
*/
const SRC = join(__dirname, "..")
const read = (p: string) => readFileSync(join(SRC, p), "utf8")

describe("erintesi celok", () => {
  const css = read("styles/globals.css")
  const block = css.slice(css.indexOf("@media (pointer: coarse)"))

  it("az osztalyok CSAK erintes-keszuleken hatnak, a --touch tokennel", () => {
    // az osztaly definiciok az @media blokkban allnak, nem rajta kivul
    const outside = css.slice(0, css.indexOf("@media (pointer: coarse)"))
    expect(outside).not.toMatch(/^\s*\.erintocel(-sor)?\s*\{/m)
    expect(block).toMatch(/\.erintocel\s*\{[^}]*min-height:\s*var\(--touch/)
    expect(block).toMatch(/\.erintocel-sor\s*\{[^}]*min-height:\s*var\(--touch/)
    // a morzsa: a lathato sor marad, a 44 px-es terulet a before elem (picasso 74871)
    expect(block).toMatch(
      /\.erintocel-zona::before\s*\{[^}]*height:\s*var\(--touch/,
    )
  })

  it.each([
    [
      "morzsa",
      "modules/products/components/product-breadcrumb/index.tsx",
      "erintocel-zona hover:text-terv-szoveg",
    ],
    [
      "lablec telefon",
      "modules/layout/templates/footer/lablec-keret.tsx",
      'className="erintocel hover:text-terv-szoveg"\n                href={`tel:',
    ],
    [
      "lablec e-mail",
      "modules/layout/templates/footer/lablec-keret.tsx",
      'className="erintocel hover:text-terv-szoveg"\n                href={`mailto:',
    ],
    [
      "osszes elolallat",
      "modules/uj-kezdolap/most-erkezett/index.tsx",
      "${LINK} erintocel",
    ],
    [
      "szuro sor",
      "modules/categories/templates/commerce/jelolo-negyzet.tsx",
      '"erintocel-sor flex items-center justify-between',
    ],
    [
      "hirlevel jelolo",
      "modules/layout/templates/footer/hirlevel-sor.tsx",
      '<label className="erintocel-sor',
    ],
    [
      "erkezes jelolo",
      "modules/erkezo-allatok/erkezes-feliratkozas.tsx",
      '<label className="erintocel-sor',
    ],
    [
      "hasonlo jelolo",
      "modules/products/components/szolj-hasonlo/index.tsx",
      '<label className="erintocel-sor',
    ],
  ])("%s viseli az osztalyt", (_nev, file, snippet) => {
    expect(read(file)).toContain(snippet)
  })
})
