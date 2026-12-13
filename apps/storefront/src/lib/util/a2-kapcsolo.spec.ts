import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { a2Aktiv, a2Belso, a2Vegleges } from "./a2-kapcsolo"

/**
 * AZ A V2 ATKAPCSOLAS TISZTA FUGGVENYEI (acrobot 71576). MI PIROSIT: ha a kapcsolo mas ertekre is bekapcsolna, mint a pontos `true`; ha a vegleges cimek (a nyitooldal es a
 * `/termek/{handle}`) nem a megfelelo A oldalra kepezodnenek, vagy a tobbi lap (kategoria, kosar, `/termek` lista, tobbszegmenses utak) is; ha a nyelv-orszag szegmens (`en-hu`)
 * kiesne; ha az elonezeti cimek nem a vegleges cimre vezetnenek vissza, vagy a ketto nem lenne egymas inverze.
 */
describe("a2Aktiv", () => {
  it("only the exact `true` switches it on", () => {
    expect(a2Aktiv({ ACROPORA_A2_AKTIV: "true" })).toBe(true)
    for (const ertek of [undefined, "", "1", "TRUE", "True", "yes", "false"])
      expect(a2Aktiv({ ACROPORA_A2_AKTIV: ertek })).toBe(false)
    expect(a2Aktiv({})).toBe(false)
  })
})

describe("a2Belso (a vegleges cimbol az A oldal)", () => {
  it("the homepage and the product page map to their A pages, query-free (the middleware adds the query)", () => {
    expect(a2Belso("/hu")).toBe("/hu/uj-kezdolap")
    expect(a2Belso("/hu/")).toBe("/hu/uj-kezdolap")
    expect(a2Belso("/hu/termek/aquaforest-reef-salt")).toBe(
      "/hu/uj-termek/aquaforest-reef-salt",
    )
    expect(a2Belso("/hu/termek/aquaforest-reef-salt/")).toBe(
      "/hu/uj-termek/aquaforest-reef-salt",
    )
  })

  it("the language-country segment survives, and an encoded handle is kept as it is", () => {
    expect(a2Belso("/en-hu")).toBe("/en-hu/uj-kezdolap")
    expect(a2Belso("/en-hu/termek/x")).toBe("/en-hu/uj-termek/x")
    expect(a2Belso("/hu/termek/%C3%A1ru")).toBe("/hu/uj-termek/%C3%A1ru")
  })

  it("nothing else has an A page", () => {
    for (const ut of [
      "/",
      "/hu/termek",
      "/hu/termek/",
      "/hu/termek/x/y",
      "/hu/kategoria/korallok",
      "/hu/cart",
      "/hu/uj-kezdolap",
      "/hu/uj-termek/x",
      "/termek/x",
      "/hux/termek/x",
    ])
      expect(a2Belso(ut)).toBeNull()
  })
})

describe("a2Vegleges (az elonezeti cimbol a vegleges)", () => {
  it("each preview address leads to its final address", () => {
    expect(a2Vegleges("/hu/uj-kezdolap")).toBe("/hu")
    expect(a2Vegleges("/hu/uj-kezdolap/")).toBe("/hu")
    expect(a2Vegleges("/hu/uj-termek/x")).toBe("/hu/termek/x")
    expect(a2Vegleges("/en-hu/uj-termek/x")).toBe("/en-hu/termek/x")
    expect(a2Vegleges("/en-hu/uj-kezdolap")).toBe("/en-hu")
  })

  it("a final or any other address is not a preview one", () => {
    for (const ut of [
      "/hu",
      "/hu/termek/x",
      "/hu/uj-termek",
      "/hu/uj-termek/x/y",
      "/uj-termek/x",
      "/hu/cart",
    ])
      expect(a2Vegleges(ut)).toBeNull()
  })

  it("the two directions are each other's inverse", () => {
    for (const vegleges of [
      "/hu",
      "/en-hu",
      "/hu/termek/x",
      "/en-hu/termek/%C3%A1",
    ]) {
      const belso = a2Belso(vegleges)!
      expect(a2Vegleges(belso)).toBe(vegleges)
    }
  })
})

describe("a sitemap csak a végleges címeket sorolja", () => {
  it("egyik sitemap-forrás sem nevezi meg az elonezeti utakat", () => {
    const gyoker = join(__dirname, "../../app")
    const fajlok = [
      join(gyoker, "sitemap.xml/route.ts"),
      ...readdirSync(join(gyoker, "sitemap/[tipus]"))
        .filter((nev) => nev.endsWith(".ts") && !nev.endsWith(".spec.ts"))
        .map((nev) => join(gyoker, "sitemap/[tipus]", nev)),
    ]
    expect(fajlok.length).toBeGreaterThan(1)
    for (const fajl of fajlok)
      expect(readFileSync(fajl, "utf-8")).not.toMatch(/uj-kezdolap|uj-termek/)
  })
})
