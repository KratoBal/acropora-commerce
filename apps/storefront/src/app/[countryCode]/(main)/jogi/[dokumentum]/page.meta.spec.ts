import { describe, expect, it } from "vitest"

import { JOGI_DOKUMENTUMOK } from "@lib/util/fogyasztobarat"

import { generateMetadata } from "./page"

const meta = (dokumentum: string) =>
  generateMetadata({
    params: Promise.resolve({ countryCode: "hu", dokumentum }),
  })

/*
  A JOGI OLDALAK META LEIRASA (K9, 2026-12-18; mert: a teszt kirakaton a hét jogi oldal egyikén sem volt `<meta name="description">`). MI PIROSIT: ha egy dokumentum leírás nélkül
  maradna (egy új dokumentum a listán `leiras` nélkül), ha a leírás rövid (a keresők a lap elejét idéznék) vagy hosszú (levágják), ha helyőrző maradna benne
  ([KITÖLTENDŐ], TO BE FILLED), vagy két oldal ugyanazt a leírást kapná; ha az ismeretlen slug leírást kapna.
*/
describe("a jogi oldalak meta leírása", () => {
  it("every legal document has its own description, 50 to 160 characters, no placeholder", async () => {
    expect(JOGI_DOKUMENTUMOK.length).toBe(7)
    const leirasok: string[] = []
    for (const doc of JOGI_DOKUMENTUMOK) {
      const m = await meta(doc.slug)
      expect(m.title, doc.slug).toBe(doc.cim)
      const leiras = String(m.description ?? "")
      expect(leiras.length, doc.slug).toBeGreaterThanOrEqual(50)
      expect(leiras.length, doc.slug).toBeLessThanOrEqual(160)
      expect(leiras, doc.slug).not.toMatch(/KITÖLTENDŐ|TO BE FILLED|HELYŐRZŐ/)
      leirasok.push(leiras)
    }
    expect(new Set(leirasok).size).toBe(leirasok.length)
  })

  it("every legal document names its own page as canonical, so a tracking parameter does not make a second address", async () => {
    for (const doc of JOGI_DOKUMENTUMOK) {
      const m = await meta(doc.slug)
      expect(m.alternates?.canonical, doc.slug).toBe(`/hu/jogi/${doc.slug}`)
    }
  })

  it("an unknown slug has no description (and keeps its 404 title)", async () => {
    const m = await meta("nincs-ilyen")
    expect(m.description).toBeUndefined()
    expect(m.alternates).toBeUndefined()
    expect(m.title).toBe("Nem található")
  })
})
