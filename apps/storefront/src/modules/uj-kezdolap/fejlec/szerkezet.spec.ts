import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

/**
 * AZ A V2 FEJLEC SZERKEZETE (card e9517f61; a kezdolap-fejlec spec-jenek parja: WCAG 2.5.8 `target-size`, es a ket orokolt biztositek). A jsdom nem szamol elrendezest, ezert a forrast meri.
 * MI PIROSIT: a kosar-link a 44 pixeles burkolo nelkul marad; a Fiokom vagy a kereso gombja 44 pixelnel alacsonyabb; a logo nem a middleware altal kihagyott /images alol jon; a menusor
 * halott linket kap (nincs cel nelkuli pont); a lap a regi fejlecet is behuzna (egyszerre ket fejlec).
 */
const forras = readFileSync(join(__dirname, "index.tsx"), "utf-8")

describe("az A v2 fejlec", () => {
  it("a kosár-link a 44 pixeles burkolóban áll", () => {
    const burkolo = forras.match(
      /data-testid="uj-kosar"[\s\S]{0,900}?<CartButton/,
    )
    expect(burkolo).not.toBeNull()
    expect(burkolo?.[0]).toContain("[&_[data-testid=nav-cart-link]]:h-11")
    expect(burkolo?.[0]).toContain("[&_[data-testid=nav-cart-link]]:min-w-11")
  })

  it("a Fiókom link és a kereső gombja legalább 44 pixel magas", () => {
    expect(
      forras.match(/href="\/account"[\s\S]*?data-testid="uj-fiok"/)?.[0],
    ).toContain("min-h-11")
    expect(forras).toMatch(/h-11 min-w-0 flex-1/)
    expect(forras).toMatch(/flex h-full w-12 shrink-0/)
  })

  it("a logó a middleware által kihagyott /images alól jön, és a fájl megvan", () => {
    const src = forras.match(/<img[\s\S]*?src="([^"]+)"/)?.[1]
    expect(src).toBe("/images/acropora-logo.svg")
    expect(() =>
      readFileSync(
        join(__dirname, "..", "..", "..", "..", "public", src!.slice(1)),
      ),
    ).not.toThrow()
  })

  it("every menu link has a target, and the old header is not pulled in", () => {
    expect(forras).toMatch(
      /pont\.href \?\?\s*pont\.oszlopok\[0\]\?\.href \?\?\s*pont\.osszes\?\.href \?\?\s*"\/store"/,
    )
    expect(forras).not.toContain("KezdolapFejlec")
    expect(forras).not.toContain('@modules/kezdolap/fejlec"')
  })

  it("a kosár-gomb az összeget is mutatja, és az ingyenes-szállítás csík a fő sor és a menüsor között áll", () => {
    expect(forras).toMatch(/<CartButton osszegMutat \/>/)
    const csik = forras.indexOf("<SzallitasiCsik")
    expect(csik).toBeGreaterThan(forras.indexOf('data-testid="uj-kosar"'))
    expect(csik).toBeLessThan(forras.indexOf('data-testid="uj-menusor"'))
  })
})
