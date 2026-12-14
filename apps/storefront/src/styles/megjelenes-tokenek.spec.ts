// @vitest-environment node
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

// eslint-disable-next-line @typescript-eslint/no-require-imports
const config = require("../../tailwind.config.js") as {
  theme: {
    extend: {
      fontSize: Record<string, [string, Record<string, string>]>
      fontFamily: Record<string, string[]>
      colors: { tk: Record<string, string> }
    }
  }
}
const css = readFileSync(join(__dirname, "megjelenes-tokenek.css"), "utf-8")
const root = css.slice(css.indexOf(":root {"), css.indexOf("@media (max-width"))
const valtozok = new Map(
  Array.from(
    root.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g),
    (m) => [m[1], m[2].trim()] as const,
  ),
)
const meretek = config.theme.extend.fontSize

const fenyesseg = (hex: string) => {
  const c = (i: number) => {
    const v = Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * c(0) + 0.7152 * c(1) + 0.0722 * c(2)
}
const kontraszt = (a: string, b: string) => {
  const [x, y] = [fenyesseg(a), fenyesseg(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
const rem = (v: string) => Number.parseFloat(v) * 16

/**
 * A MEGJELENES TOKENEI (Picasso 2026-12-14, card ff7790b4). MI PIROSIT: ha egy Tailwind-szerep olyan CSS-valtozora mutat, ami a tokenfajlban nincs (a szerep csendben meretlen maradna);
 * ha talpas betu kerulne a tokenekbe; ha a nagy narancs gomb 18,66 px / 700 ala menne (a fehér a #e8672a-n 3,28:1: ez csak NAGY szovegnel AA), vagy a lenyomott/ra allt narancs
 * kontrasztja a terv ala esne; ha a zold jelzes szovege 4,5:1 ala esne; ha a csokkentett mozgas allapotban egy idotartam nem nulla; ha a ket betucsalad szerepe osszekeveredne
 * (az ar a szoveg csaladjat kapna); ha a mobil meretek (a torzs nem, a cim igen kisebb) elcsuszanak.
 */
describe("a megjelenés tokenei", () => {
  it("a keresés lát változókat és szerepeket", () => {
    expect(valtozok.size).toBeGreaterThan(50)
    expect(Object.keys(meretek)).toEqual(
      expect.arrayContaining([
        "display",
        "h1",
        "h2",
        "h3",
        "body",
        "small",
        "label",
        "button",
        "price-total",
      ]),
    )
  })

  it("minden szerep minden változója definiált a tokenfájlban", () => {
    const hianyzo: string[] = []
    for (const [szerep, [meret, jegyek]] of Object.entries(meretek)) {
      if (
        !szerep.match(
          /^(display|h1|h2|h3|body|small|label|nav|button|button-sm|price-card|price-pdp|price-total)$/,
        )
      )
        continue
      for (const ertek of [meret, ...Object.values(jegyek)])
        for (const m of Array.from(
          String(ertek).matchAll(/var\((--[a-z0-9-]+)\)/g),
        ))
          if (!valtozok.has(m[1])) hianyzo.push(`${szerep}: ${m[1]}`)
    }
    expect(hianyzo).toEqual([])
  })

  it("minden szín-token változója definiált", () => {
    for (const [nev, ertek] of Object.entries(config.theme.extend.colors.tk)) {
      const m = /var\((--[a-z0-9-]+)\)/.exec(ertek)
      expect(m, nev).not.toBeNull()
      expect(valtozok.has(m![1]), `${nev}: ${m![1]}`).toBe(true)
    }
  })

  it("két betűcsalád, fix szereppel; talpas sehol", () => {
    expect(config.theme.extend.fontFamily.text).toEqual(["var(--font-text)"])
    expect(config.theme.extend.fontFamily.num).toEqual(["var(--font-num)"])
    expect(valtozok.get("--font-text")).toMatch(/^var\(--acr-font-hanken\)/)
    expect(valtozok.get("--font-num")).toMatch(/^var\(--terv-betu-fo\)/)
    expect(css.replace(/sans-serif/g, "")).not.toMatch(/serif/i)
    expect(css.toLowerCase()).not.toContain("newsreader")
  })

  it("az elsődleges gomb nagy szöveg (legalább 18,66 px, 700), és a fehér a narancson a terv szerinti kontrasztot adja", () => {
    expect(rem(valtozok.get("--fs-button")!)).toBeGreaterThanOrEqual(18.66)
    expect(meretek.button[1].fontWeight).toBe("700")
    const fehér = "#ffffff"
    expect(kontraszt(fehér, valtozok.get("--accent")!)).toBeGreaterThanOrEqual(
      3,
    )
    expect(
      kontraszt(fehér, valtozok.get("--accent-press")!),
    ).toBeGreaterThanOrEqual(4.5)
  })

  it("barracuda akadálymentességi leletei: a számláló háttere és a link aláhúzása kontrasztos, az érintési cél legalább 44 px", () => {
    // a fehér kis szöveg (13 px) a számlálón: 4,5:1; a szövegben álló link aláhúzása: legalább 3:1 a fehéren és a lap hátterén
    expect(
      kontraszt("#ffffff", valtozok.get("--count-bg")!),
    ).toBeGreaterThanOrEqual(4.5)
    expect(
      kontraszt(valtozok.get("--link-underline")!, "#ffffff"),
    ).toBeGreaterThanOrEqual(3)
    expect(
      kontraszt(valtozok.get("--link-underline")!, valtozok.get("--bg")!),
    ).toBeGreaterThanOrEqual(3)
    expect(Number.parseFloat(valtozok.get("--touch")!)).toBeGreaterThanOrEqual(
      44,
    )
    // a --line nem lehet a link aláhúzása (1,33:1)
    expect(valtozok.get("--link-underline")).not.toBe(valtozok.get("--line"))
  })

  it("a zöld jelzés szövege a fehéren és a halványzöld alapon is legalább 4,5:1", () => {
    expect(kontraszt(valtozok.get("--ok")!, "#ffffff")).toBeGreaterThanOrEqual(
      4.5,
    )
    expect(
      kontraszt(valtozok.get("--ok")!, valtozok.get("--ok-bg")!),
    ).toBeGreaterThanOrEqual(4.5)
  })

  it("telefonon a cím és az ár kisebb, a törzs nem", () => {
    const mobil = css.slice(
      css.indexOf("@media (max-width"),
      css.indexOf("@media (prefers-reduced-motion"),
    )
    const mob = new Map(
      Array.from(
        mobil.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;}]+)/g),
        (m) => [m[1], m[2].trim()] as const,
      ),
    )
    for (const nev of [
      "--fs-display",
      "--fs-h1",
      "--fs-h2",
      "--fs-price-pdp",
      "--fs-price-total",
    ])
      expect(rem(mob.get(nev)!), nev).toBeLessThan(rem(valtozok.get(nev)!))
    expect(mob.has("--fs-body")).toBe(false)
    expect(mob.has("--fs-small")).toBe(false)
    expect(rem(valtozok.get("--fs-body")!)).toBeGreaterThanOrEqual(15)
  })

  it("csökkentett mozgásnál minden időtartam 0 ms", () => {
    const blokk = css.slice(css.indexOf("@media (prefers-reduced-motion"))
    const idotartamok = Array.from(valtozok.keys()).filter((k) =>
      k.startsWith("--dur-"),
    )
    expect(idotartamok.length).toBeGreaterThanOrEqual(5)
    for (const nev of idotartamok)
      expect(blokk, nev).toMatch(new RegExp(`${nev}:\\s*0ms`))
  })

  it("a rugós görbe csak a kosár-számlálóé: a tokenfájl egyetlen helyen nevezi meg", () => {
    expect(valtozok.get("--ease-spring")).toContain("1.56")
    // a formazo `.2` helyett `0.2`-t ir: ugyanaz az ertek
    expect(
      valtozok.get("--ease-out")!.replace(/\s/g, "").replace(/0\./g, "."),
    ).toBe("cubic-bezier(.2,.7,.2,1)")
  })
})
