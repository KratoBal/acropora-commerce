import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

/*
  A KOSAR, A FIOK, A PENZTAR ES A RENDELES-LAPOK NEM INDEXELHETOK (S12, nautilus audit 2026-12-16; a rendeles-lapok a FE-4 ota). A robots.txt a kosarat, a penztarat es a fiokot NEM tiltja (a noindexet a Google csak letoltve latja); a rendeles-lapokat tiltja, de
  egy mar felfedezett, belinkelt cim a Disallow ellenere is bekerulhet az indexbe: a laponkenti meta robots ezt zarja. MI PIROSIT: ha a negy
  helyen egy elveszti a `robots: { index: false }` sort (egy atirt metaadat-fuggveny vagy egy uj layout elviszi); ha csak az `index` all, a `follow` nem.
*/
const app = (p: string) =>
  readFileSync(join(__dirname, "[countryCode]", p), "utf8")

describe("a nem indexelheto lapok", () => {
  it.each([
    ["kosar", "(main)/cart/page.tsx"],
    ["penztar", "(checkout)/checkout/page.tsx"],
    ["fiok (layout, minden alatta levo lapra)", "(main)/account/layout.tsx"],
    ["rendeles-lapok (layout)", "(main)/order/layout.tsx"],
    ["a cim megerositese (tokenes cim)", "email-megerosites/page.tsx"],
  ])("%s: robots index false, follow false", (_nev, fajl) => {
    const forras = app(fajl)
    expect(forras).toMatch(
      /robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/,
    )
  })
})
