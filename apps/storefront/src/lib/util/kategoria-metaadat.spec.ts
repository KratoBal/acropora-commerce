import { describe, expect, it } from "vitest"

import {
  kategoriaKepe,
  menubenLathato,
  metaSzoveg,
  nyitolapOldalt,
} from "./kategoria-metaadat"

/**
 * A KATEGORIA-KEZELO METAADATANAK OLVASASA (card adf9ee85). MI PIROSIT: ha a jelzo hianya rejtene a menubol vagy jelolne a nyitolapra;
 * ha a "true" szoveg logikai igaznak szamitana; ha az ures vagy szokozos szoveg ertek lenne; ha a kep `src`-jebe kulso hoszt kerulhetne
 * protokoll-relativ (`//`) vagy fordított perjeles (`/\`) alakkal, vagy `javascript:`, `data:`, `http:` cim.
 */
describe("kategoria-metaadat", () => {
  it("the two flags: only an explicit false hides, only an explicit true marks", () => {
    expect(menubenLathato({})).toBe(true)
    expect(menubenLathato({ metadata: null })).toBe(true)
    expect(menubenLathato({ metadata: { show_in_menu: "false" } })).toBe(true)
    expect(menubenLathato({ metadata: { show_in_menu: false } })).toBe(false)
    expect(nyitolapOldalt({ metadata: null })).toBe(false)
    expect(nyitolapOldalt({ metadata: { homepage_side: "true" } })).toBe(false)
    expect(nyitolapOldalt({ metadata: { homepage_side: true } })).toBe(true)
  })

  it("a text key: trimmed, and empty or non-text is null", () => {
    expect(metaSzoveg({ metadata: { seo_title: "  Cím " } }, "seo_title")).toBe(
      "Cím",
    )
    expect(metaSzoveg({ metadata: { seo_title: " " } }, "seo_title")).toBeNull()
    expect(metaSzoveg({ metadata: { seo_title: 5 } }, "seo_title")).toBeNull()
  })

  it("the image: https or a same-origin path only", () => {
    const kep = (image_url: unknown) =>
      kategoriaKepe({ metadata: { image_url } })
    expect(kep("https://cdn.example/a.png")).toBe("https://cdn.example/a.png")
    expect(kep("/static/a.png")).toBe("/static/a.png")
    for (const rossz of [
      "//evil.example/a.png",
      "/\\evil.example/a.png",
      "http://cdn.example/a.png",
      "javascript:alert(1)",
      "data:image/png;base64,AAAA",
      "https:///a.png",
      "",
    ])
      expect(kep(rossz), rossz).toBeNull()
  })
})
