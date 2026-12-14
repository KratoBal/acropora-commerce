// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

const css = readFileSync(join(__dirname, "termek-megjelenes.css"), "utf-8")
const kod = css.replace(/\/\*[\s\S]*?\*\//g, "")
const layout = readFileSync(join(__dirname, "..", "app", "layout.tsx"), "utf-8")
const a2lap = readFileSync(
  join(
    __dirname,
    "..",
    "modules",
    "products",
    "templates",
    "a2-lap",
    "index.tsx",
  ),
  "utf-8",
)

const szabalyok = Array.from(kod.matchAll(/([^{}]+)\{([^{}]*)\}/g), (m) => ({
  valasztok: m[1].split(",").map((s) => s.trim()),
  torzs: m[2],
}))

/**
 * A TERMEKOLDAL MEGJELENESI SZABALYAI (Picasso 2026-12-14). MI PIROSIT: ha egy szabaly kilogna az A v2 termekoldal jelolojerol (`data-lap="termek"`) es a regi oldalt, a kosarat vagy a listakat is atirna;
 * ha a betumeret, a fo gomb merete vagy a szinek sajat szamot kapnak a token helyett; ha a fo gomb 19 px / 700 ala menne vagy 52 pxnel alacsonyabb lenne; ha az A v2 oldal elvesztene a jelolot;
 * ha a fajl a `globals.css` ELE toltodne (a regi, azonos specificitasu szabalyok nyernenek).
 */
describe("a termékoldal megjelenése", () => {
  it("a keresés lát szabályokat", () => {
    expect(szabalyok.length).toBeGreaterThan(20)
  })

  it("minden választó az A v2 termékoldal jelölőjén belül van", () => {
    const kilogo = szabalyok.flatMap((s) =>
      s.valasztok.filter(
        (v) =>
          !v.startsWith('[data-lap="termek"]') &&
          // a gorgetesi margo a dokumentumon all, de csak ha van A v2 termekoldal a lapon
          v !== 'html:has([data-lap="termek"])',
      ),
    )
    expect(kilogo).toEqual([])
  })

  it("a betűméretek és a színek tokenből jönnek: sem saját px-méret (a leptető jele kivételével), sem nyers szín (a fehér és a hover-háttér kivételével)", () => {
    const hibak: string[] = []
    for (const s of szabalyok)
      for (const [, nev, ertek] of Array.from(
        s.torzs.matchAll(/([a-z-]+)\s*:\s*([^;]+);/g),
      )) {
        const v = ertek.trim()
        if (nev === "font-size" && !v.startsWith("var(") && v !== "20px")
          hibak.push(`${s.valasztok[0]}: font-size ${v}`)
        if (
          /^(color|background|background-color)$/.test(nev) &&
          /#[0-9a-f]{3,6}\b/i.test(v) &&
          !/^(#fff|#eef2f6)\b/i.test(v)
        )
          hibak.push(`${s.valasztok[0]}: ${nev} ${v}`)
      }
    expect(hibak).toEqual([])
  })

  it("a fő gomb: 19 px-es szerep (--fs-button), 700, 52 px magas, a narancs tokenje, nem a --line színű letiltott állapot is tokenből", () => {
    const gomb = szabalyok.find(
      (s) =>
        s.valasztok.length === 1 &&
        s.valasztok[0] ===
          '[data-lap="termek"] button[data-testid="add-product-button"]',
    )!
    expect(gomb.torzs).toContain("font-size: var(--fs-button)")
    expect(gomb.torzs).toContain("font-weight: var(--fw-button)")
    expect(gomb.torzs).toContain("height: 52px")
    expect(gomb.torzs).toContain("background: var(--accent)")
    const press = szabalyok.find((s) =>
      s.valasztok.some((v) => v.endsWith(":active:not(:disabled)")),
    )!
    expect(press.torzs).toContain("var(--accent-press)")
  })

  it("a leptető és a mennyiség 44 px (--touch) széles célú, az ár a számok betűjében áll", () => {
    expect(kod).toContain("width: var(--touch)")
    expect(kod).toMatch(
      /product-price-doboz[\s\S]*font-family: var\(--font-num\)/,
    )
  })

  it("a fájl a globals.css UTÁN töltődik, és az A v2 oldal viseli a jelölőt", () => {
    expect(layout.indexOf('"styles/termek-megjelenes.css"')).toBeGreaterThan(
      layout.indexOf('"styles/globals.css"'),
    )
    expect(a2lap).toContain('data-lap="termek"')
  })

  /**
   * AZ ARVA SZABALY ERZEKELESE (barracuda 72073): a stiluslap szinte minden szabalya egy `data-testid`-re es a komponens szerkezetere akaszkodik; ha egy kozos komponens atnevezi a jelolot, a megjelenes
   * CSENDBEN elmarad. Ez az orzo minden szabaly `data-testid`-jenek megkeresi a forrasat a `src` alatt (nem spec fajlban): egy atnevezes vagy torles itt pirosit. A teljes, renderelt illesztes
   * (az A2Lap kitoltott termekkel, minden valasztora talalat) a kovetkezo szint; ez a forras-szintu, olcso vedelem.
   */
  it("a szabalyok minden data-testid jelolojenek van forrasa a komponensek kozott (nem arvult el)", () => {
    const jelolok = Array.from(
      new Set(
        Array.from(kod.matchAll(/data-testid="([a-z0-9-]+)"/gi), (m) => m[1]),
      ),
    )
    expect(jelolok.length).toBeGreaterThan(15)
    const gyoker = join(__dirname, "..")
    const fajlok: string[] = []
    const jar = (mappa: string) => {
      for (const nev of readdirSync(mappa)) {
        const ut = join(mappa, nev)
        if (statSync(ut).isDirectory()) jar(ut)
        else if (/\.tsx?$/.test(nev) && !/\.spec\.tsx?$/.test(nev))
          fajlok.push(ut)
      }
    }
    jar(gyoker)
    const forras = fajlok.map((f) => readFileSync(f, "utf-8")).join("\n")
    // a sablonnal kepzett jelolo (pl. `${elotag}-ugras`) a vegzodesevel (`}-ugras`) talalhato meg
    const arvak = jelolok.filter(
      (j) =>
        !forras.includes(j) &&
        !forras.includes("}" + j.slice(j.lastIndexOf("-"))),
    )
    expect(arvak).toEqual([])
  })
})
