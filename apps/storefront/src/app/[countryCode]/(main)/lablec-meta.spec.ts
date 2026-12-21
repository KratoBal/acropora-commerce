import { describe, expect, it } from "vitest"

import { generateMetadata as fizetes } from "./fizetes/page"
import { generateMetadata as kepes } from "./jogi/kepes-tajekoztato/page"
import { generateMetadata as szallitas } from "./szallitas/page"

/*
  A LABLEC HARMA NEM-JOGI-LISTAS OLDALANAK META LEIRASA (K9, acrobot 77366). A jogi dokumentumoknak (`jogi/[dokumentum]/page.meta.spec.ts`)
  mar volt leirasuk; a Fizetes, a Szallitas es a Kepes tajekoztato egy-egy rovid mondatot kapott (36, 51, 52 karakter), amit a kereso a lap
  elejerol idezett volna. MI PIROSIT: ha egy leiras 70 karakternel rovidebb vagy 160-nal hosszabb lenne, ha helyorzo maradna benne
  ([KITOLTENDO]), ha ket oldal ugyanazt a leirast kapna, ha az og:description elterne a leirastol, vagy ha az oldal elvesztene a canonicalt.
*/
const params = { params: Promise.resolve({ countryCode: "hu" }) }

describe("a lábléc oldalainak meta leírása", () => {
  it("each page has its own description of 70 to 160 characters, no placeholder, and the same text in og:description", async () => {
    const oldalak = [
      ["fizetes", await fizetes(params)],
      ["szallitas", await szallitas(params)],
      ["kepes-tajekoztato", await kepes(params)],
    ] as const
    const leirasok: string[] = []
    for (const [nev, m] of oldalak) {
      const leiras = String(m.description ?? "")
      expect(leiras.length, nev).toBeGreaterThanOrEqual(70)
      expect(leiras.length, nev).toBeLessThanOrEqual(160)
      expect(leiras, nev).not.toMatch(/KITÖLTENDŐ|TO BE FILLED|HELYŐRZŐ/i)
      expect(m.openGraph?.description, nev).toBe(leiras)
      expect(m.alternates?.canonical, nev).toBeTruthy()
      leirasok.push(leiras)
    }
    expect(new Set(leirasok).size).toBe(leirasok.length)
  })
})
