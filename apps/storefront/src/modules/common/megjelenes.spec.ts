import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  BTN_TEXT,
  KARTYA,
  LINK,
} from "./megjelenes"

const SRC = join(__dirname, "..", "..")
const forrasok = (mappa: string): string[] =>
  readdirSync(mappa).flatMap((nev) => {
    const ut = join(mappa, nev)
    if (statSync(ut).isDirectory()) return forrasok(ut)
    return /\.tsx?$/.test(nev) && !/\.spec\.tsx?$/.test(nev) ? [ut] : []
  })

/**
 * A KOZOS MEGJELENES-OSZTALYOK (Picasso, 2026-12-14). MI PIROSIT: ha a fo gomb nem a 19 px / 700 nagy szoveg szerepe (a feher a narancson csak ott megfelelo), nem a narancs, vagy nem 52 px
 * magas; ha a masodlagos gomb vagy a szoveges gomb 44 px ala menne (barracuda 19. pont); ha a link kek vagy a --line szinu alahuzast kapna (1,33:1); ha a fo gomb szinen kivul mas
 * narancs-felulet is a kosarban megjelenne (a narancs EGY dolgot jelent: az oldal fo muveletet); ha a kosar komponensei sajat pixelmeretet vagy talpas betut irnak a szerepek helyett.
 */
describe("a közös megjelenés-osztályok", () => {
  it("a fő gomb: narancs, nagy szöveg (text-button), fehér, 52 px", () => {
    expect(BTN_PRIMARY).toContain("bg-tk-accent ")
    expect(BTN_PRIMARY).toContain("text-button")
    expect(BTN_PRIMARY).toContain("text-white")
    expect(BTN_PRIMARY).toContain("h-[52px]")
    expect(BTN_PRIMARY).toContain("active:bg-tk-accent-press")
  })

  it("a másodlagos és a szöveges gomb legalább 44 px (a --touch token), a másodlagos nem narancs", () => {
    expect(BTN_SECONDARY).toContain("h-[var(--touch)]")
    expect(BTN_SECONDARY).not.toContain("bg-tk-accent")
    expect(BTN_TEXT).toContain("min-h-[var(--touch)]")
  })

  it("a link tintaszínű, vékony, a --link-underline színű aláhúzással; nem kék, nem --line", () => {
    expect(LINK).toContain("text-tk-ink")
    expect(LINK).toContain("decoration-[color:var(--link-underline)]")
    expect(LINK).not.toMatch(/blue|ocean|--line/)
    expect(BTN_TEXT).toContain("decoration-[color:var(--link-underline)]")
  })

  it("a kártya a token sarkát és árnyékát viseli", () => {
    expect(KARTYA).toContain("rounded-[var(--r-card)]")
    expect(KARTYA).toContain("shadow-[var(--sh-1)]")
  })

  it("a kosár egyetlen fájlja sem ír saját pixelméretet, talpas betűt vagy ritkított nagybetűt; narancs felületet csak a fő gomb ad", () => {
    const fajlok = forrasok(join(SRC, "modules/cart"))
    expect(fajlok.length).toBeGreaterThanOrEqual(15)
    const kod = (f: string) =>
      readFileSync(f, "utf-8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "")
    const hibak = fajlok.flatMap((f) => {
      const k = kod(f)
      return [
        ...(/text-\[\d+(\.\d+)?px\]/.test(k) ? [`${f}: saját pixelméret`] : []),
        ...(k.includes("font-kiemelt") ? [`${f}: talpas`] : []),
        ...(/uppercase/.test(k) ? [`${f}: nagybetű`] : []),
        ...(/bg-tk-accent(?!-)/.test(k) && !/ingyenes-szallitas-sav/.test(f)
          ? [`${f}: narancs felület`]
          : []),
      ]
    })
    expect(hibak.map((h) => h.replace(SRC, ""))).toEqual([])
  })
})
