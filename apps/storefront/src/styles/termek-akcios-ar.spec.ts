// @vitest-environment node
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

const css = readFileSync(join(__dirname, "termek-megjelenes.css"), "utf-8")
const kod = css.replace(/\/\*[\s\S]*?\*\//g, "")
const szabalyok = Array.from(kod.matchAll(/([^{}]+)\{([^{}]*)\}/g), (m) => ({
  valasztok: m[1].split(",").map((s) => s.replace(/\s+/g, " ").trim()),
  torzs: m[2],
}))
const szabaly = (re: RegExp) =>
  szabalyok.filter((s) => s.valasztok.some((v) => re.test(v)))

/*
  A CSOKKENTES SORAI KICSIK, AZ AR NAGY (K11, 2026-12-17). A termekoldal stilusa a doboz MINDEN `span`-jat az ar meretere allitja, ezert a komponens sajat kis
  osztalya a `span`-okon nem hatott (a teszt kirakaton merve: 28 px a „Korabbi legalacsonyabb ar” felirat es a szazalek). MI PIROSIT: ha az athuzott regi ar
  `p`-je es annak `span`-jai, vagy a szazalek NEM kap kicsi (--fs-small) meretet a termeklap arabozban, a ragados savban es a zarosorban; ha a kicsi szabaly
  ELOBB allna, mint az ar-szabaly (egyenlo specificitasnal a keso nyer, de itt a specificitas is nagyobb: a fa a szabaly tulajdonsaga, nem a sorrend).
*/
describe("termek-megjelenes.css: az akcios ar sorai", () => {
  it("the old-price paragraph, its spans and the percentage get the SMALL size in the price box, the sticky bar and the closing row", () => {
    const kicsi = szabalyok.filter(
      (s) =>
        /font-size:\s*var\(--fs-small\)/.test(s.torzs) &&
        s.valasztok.some((v) => /product-price-szazalek/.test(v)),
    )
    expect(kicsi.length).toBe(1)
    const valasztok = kicsi[0]!.valasztok.join(" | ")
    for (const doboz of [
      "product-price-doboz",
      "ragados-sav-ar",
      "zarosor-ar",
    ]) {
      expect(valasztok).toContain(`[data-testid="${doboz}"] p`)
      expect(valasztok).toContain(`[data-testid="${doboz}"] p span`)
    }
    // az ar-szabaly marad nagy: a kicsi szabaly a `p`-re es a szazalekra szol, az `ar` (`product-price`) nem szerepel benne
    expect(valasztok).not.toMatch(/\[data-testid="product-price"\]/)
  })

  it("the small rule is MORE specific than the price rule that sizes every span of the box", () => {
    const arSzabaly = szabaly(/product-price-doboz"\]\s+span$/).find((s) =>
      /font-size:\s*var\(--fs-price-pdp\)/.test(s.torzs),
    )
    expect(arSzabaly, "az ar-szabaly").toBeDefined()
    const arValasztok = arSzabaly!.valasztok.find((v) =>
      /product-price-doboz"\] span$/.test(v),
    )!
    // a specificitas ket szamlaloja: attributum-szelektorok es elem-nevek
    const spec = (v: string) => ({
      attr: (v.match(/\[/g) ?? []).length,
      elem: (v.replace(/\[[^\]]*\]/g, "").match(/(^|\s)[a-z]+/g) ?? []).length,
    })
    const kicsiSpan =
      '[data-lap="termek"] [data-testid="a2-info"] [data-testid="product-price-doboz"] p span'
    const kicsiSzazalek =
      '[data-lap="termek"] [data-testid="a2-info"] [data-testid="product-price-doboz"] [data-testid="product-price-szazalek"]'
    expect(css.replace(/\s+/g, " ")).toContain(kicsiSpan)
    expect(css.replace(/\s+/g, " ")).toContain(kicsiSzazalek)
    const ar = spec(arValasztok)
    const span = spec(kicsiSpan)
    const szazalek = spec(kicsiSzazalek)
    // a `p span` ugyanannyi attributum + eggyel TOBB elem; a szazalek eggyel TOBB attributum es egyel kevesebb elem
    expect(span.attr).toBeGreaterThanOrEqual(ar.attr)
    expect(span.elem).toBeGreaterThan(ar.elem)
    expect(szazalek.attr).toBeGreaterThan(ar.attr)
  })
})
