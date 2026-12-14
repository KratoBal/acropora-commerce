import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

import { cacheAzonositoKell } from "./cache-azonosito"

const sutik = (...nevek: string[]) => ({
  has: (n: string) => nevek.includes(n),
})

/*
  KINEK JAR A CACHE-SUTI (FE-7 3. resz). MI PIROSIT: egy allapot nelkuli
  latogato `Set-Cookie`-t kap (a publikus lap nem CDN-tarolhato); egy kosaras
  vagy belepett latogato nem kapja vissza a lejart sutit (a kosar-urites
  elmarad); akinek mar van, ujat kap.
*/
describe("a cache-süti", () => {
  it("állapot nélküli látogatónak nem jár", () => {
    expect(cacheAzonositoKell(sutik())).toBe(false)
    expect(cacheAzonositoKell(sutik("valami_mas"))).toBe(false)
  })

  it("kosárral vagy belépéssel jár, ha hiányzik", () => {
    expect(cacheAzonositoKell(sutik("_medusa_cart_id"))).toBe(true)
    expect(cacheAzonositoKell(sutik("_medusa_jwt"))).toBe(true)
  })

  it("aki már kapott, nem kap újat", () => {
    expect(
      cacheAzonositoKell(sutik("_medusa_cart_id", "_medusa_cache_id")),
    ).toBe(false)
  })
})

/**
 * A CACHE-AZONOSITO SUTI ATTRIBUTUMAI (barracuda eles elotti lista 2.3, 2026-12-14). MI PIROSIT: ha a suti megint attributum nelkul keszulne (se httpOnly, se sameSite, se secure); ha eleseben nem lenne
 * `secure`, vagy fejlesztoi http-n lenne (a tobbi suti is a NODE_ENV-re kotott); ha a ket kiallito hely (a middleware es a szerver-muvelet) valamelyike sajat, attributum nelkuli `set`-et hasznalna a kozos
 * beallitas helyett.
 */
describe("a cache-azonosító süti attribútumai", () => {
  it("httpOnly, sameSite lax, élesben secure; fejlesztőin nem", async () => {
    const { cacheAzonositoSutiBeallitas } = await import("./cache-azonosito")
    expect(cacheAzonositoSutiBeallitas({ NODE_ENV: "production" })).toEqual({
      maxAge: 60 * 60 * 24,
      httpOnly: true,
      sameSite: "lax",
      secure: true,
    })
    expect(
      cacheAzonositoSutiBeallitas({ NODE_ENV: "development" }).secure,
    ).toBe(false)
    expect(cacheAzonositoSutiBeallitas({}).httpOnly).toBe(true)
  })

  it("mindkét kiállító hely a közös beállítást használja, kliens-kód nem olvassa a sütit", () => {
    const olvas = (ut: string) => readFileSync(join(process.cwd(), ut), "utf-8")
    for (const ut of ["src/middleware.ts", "src/lib/data/cookies.ts"]) {
      const k = olvas(ut)
      const i = k.search(/\.set\(\s*CACHE_AZONOSITO_SUTI,/)
      expect(i, ut).toBeGreaterThan(-1)
      expect(k.slice(i, i + 220), ut).toContain("cacheAzonositoSutiBeallitas()")
    }
    // a `document.cookie`-t csak a sutihozzajarulas olvassa; ez a suti nem lehet kliens-oldali
    const kliens = readFileSync(
      join(process.cwd(), "src/modules/suti/suti-ablak.tsx"),
      "utf-8",
    )
    expect(kliens).not.toContain("_medusa_cache_id")
  })
})
