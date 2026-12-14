// @vitest-environment node
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

const css = readFileSync(join(__dirname, "mezok-megjelenes.css"), "utf-8")
const kod = css.replace(/\/\*[\s\S]*?\*\//g, "")
const layout = readFileSync(join(__dirname, "..", "app", "layout.tsx"), "utf-8")
const nativeSelect = readFileSync(
  join(
    __dirname,
    "..",
    "modules",
    "common",
    "components",
    "native-select",
    "index.tsx",
  ),
  "utf-8",
)
const tokenek = readFileSync(join(__dirname, "megjelenes-tokenek.css"), "utf-8")

const szabalyok = Array.from(kod.matchAll(/([^{}]+)\{([^{}]*)\}/g), (m) => ({
  valasztok: m[1].split(",").map((s) => s.trim()),
  torzs: m[2],
}))
const torzs = (re: RegExp) =>
  szabalyok.filter((s) => s.valasztok.some((v) => re.test(v)))

/**
 * A MEZOK MEGJELENESE (Picasso 2026-12-14; barracuda 72340). MI PIROSIT: ha egy szabaly kilogna az A v2 jelolorol (`[data-a2="true"]`) es a regi oldalakat (kapcsolo nelkul) is atirna; ha a mezo
 * kerete a `--line`-ra (1,33:1) esne vissza, vagy sajat szint kapna a `--field-border` helyett; ha a fokusz elveszne (nincs 3 px --focus gyuru, vagy a keret nem valt --focus-ra); ha egy mezon
 * `outline: none` allna; ha a mezo 44 px (--touch) alatt maradna; ha a jelolo nem lenne a gyokerhez kotve; ha a kozos legordulo nem kapna a marker-osztalyat; ha a stilusfajl nem toltodne be.
 */
describe("mezok-megjelenes.css", () => {
  it("every rule is scoped to the A v2 marker, none outside it", () => {
    expect(szabalyok.length).toBeGreaterThan(5)
    for (const { valasztok } of szabalyok)
      for (const v of valasztok)
        expect(v.startsWith('[data-a2="true"]')).toBe(true)
  })

  it("the field border is the field token (3:1), hover its own token, never the card line", () => {
    for (const re of [/\.floating-field input$/, /\.native-select-doboz$/]) {
      const t = torzs(re)[0]!.torzs
      expect(t).toContain("border: 1px solid var(--field-border)")
      expect(t).toContain("border-radius: var(--r-btn)")
      expect(t).toContain("min-height: var(--touch)")
    }
    expect(kod).not.toMatch(/var\(--line\)/)
    expect(torzs(/\.floating-field input:hover$/)[0]!.torzs).toContain(
      "var(--field-border-hover)",
    )
    expect(tokenek).toMatch(/--field-border:\s*#76869a/)
  })

  it("the focus is the 3 px focus ring with a 2 px offset and the border turns to the focus colour; no field removes its outline", () => {
    for (const re of [/input:focus$/, /\.native-select-doboz:focus-within$/]) {
      const t = torzs(re)[0]!.torzs
      expect(t).toContain("outline: 3px solid var(--focus)")
      expect(t).toContain("outline-offset: 2px")
    }
    expect(torzs(/input:focus$/)[0]!.torzs).toContain(
      "border-color: var(--focus)",
    )
    expect(torzs(/\.native-select-doboz:focus-within$/)[0]!.torzs).toContain(
      "border-color: var(--focus)",
    )
    expect(kod).not.toMatch(/outline:\s*(none|0)\b/)
  })

  it("the radio mark is 24 px with the field border, checked: ink fill with a white dot", () => {
    expect(torzs(/radio-button"\]$/)[0]!.torzs).toMatch(
      /width: 24px[\s\S]*height: 24px/,
    )
    expect(torzs(/radio-button"\] > div$/)[0]!.torzs).toContain(
      "1.5px solid var(--field-border)",
    )
    expect(torzs(/\[data-state="checked"\] > div$/)[0]!.torzs).toContain(
      "background: var(--ink)",
    )
  })

  it("the checkout country select loses the native arrow and gets its own (appearance none + a svg background)", () => {
    const t = torzs(/select\.penztar-select-a2$/)[0]!.torzs
    expect(t).toContain("appearance: none")
    expect(t).toMatch(/background-image: url\("data:image\/svg\+xml/)
    expect(t).toContain("padding-right: 40px")
  })

  it("the root layout sets the marker from the run-time switch and loads the file after the global css; the shared select carries the marker class", () => {
    expect(layout).toContain('import "styles/mezok-megjelenes.css"')
    expect(layout.indexOf('"styles/globals.css"')).toBeLessThan(
      layout.indexOf('"styles/mezok-megjelenes.css"'),
    )
    expect(layout).toMatch(
      /data-a2=\{a2Aktiv\(process\.env\) \? "true" : undefined\}/,
    )
    expect(nativeSelect).toContain("native-select-doboz")
  })
})
