import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

/**
 * AZ A V2 PALETTA EGY HELYEN (task commerce-a2-tokenek; acrobot 71761). MI PIROSIT: ha egy A v2 komponens a paletta egy szinet nyers hexkent irna le (a kovetkezo oldal is igy kezdene, es a szinek kulon elcsuszhatnak);
 * ha a tailwind konfig elvesztene egy nevet, amit a komponensek hasznalnak; ha egy token erteke megvaltozna a mockup (`A.css`) szinerol.
 */
const PALETTA: Record<string, string> = {
  ink: "#1b2733",
  "ink-strong": "#16212b",
  line: "#dfe5ea",
  slate: "#6b7885",
  // not the mockup's: small grey text on the pale blue box needs 4,5:1 (nautilus 2026-12-28)
  "slate-dark": "#5c6975",
  navy: "#0f2a44",
  ocean: "#17426a",
  orange: "#e8672a",
  // darker than the mockup's #c4571f, which measured 4,02:1 as 13 px link text (nautilus 2026-12-28); text only
  "orange-dark": "#b04a18",
  green: "#1f8a4c",
}

const gyoker = join(__dirname, "../..")
const fajlok = (mappa: string): string[] =>
  readdirSync(mappa).flatMap((nev) => {
    const ut = join(mappa, nev)
    if (statSync(ut).isDirectory()) return fajlok(ut)
    return /\.tsx$/.test(ut) && !/\.spec\.tsx$/.test(ut) ? [ut] : []
  })

describe("az A v2 paletta", () => {
  it("every colour is in the tailwind config with its value", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const konfig = require(join(gyoker, "../tailwind.config.js")) as {
      theme: { extend: { colors: { a2?: Record<string, string> } } }
    }
    expect(konfig.theme.extend.colors.a2).toEqual(PALETTA)
  })

  it("no component writes a palette colour as a raw hex class (`text-[#1b2733]`)", () => {
    const hexek = Object.values(PALETTA).map((h) => h.slice(1))
    const minta = new RegExp(`-\\[#(?:${hexek.join("|")})\\](?![/\\w])`, "i")
    const talalat = fajlok(gyoker).filter((f) =>
      minta.test(readFileSync(f, "utf-8")),
    )
    expect(talalat).toEqual([])
  })
})
