import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

/**
 * A KIRAKAT SABLONJA ES A DOCKERFILE-JA MEGNEVEZI MINDEN VALTOZOT, AMIT A KOD OLVAS (E2, acrobot 76593, 2026-12-18).
 *
 * MIERT: egy valtozo, amit a kod olvas, de a sablon nem nevez meg, azt a sablonbol epitett kornyezetben senki nem allitja be, es a
 * legtobb CSENDBEN hianyzik (a kirakat vedelem nelkul all, egy merokod nem toltodik). A `NEXT_PUBLIC_*` ertek raadasul a BUILDBE eg:
 * a Dockerfile-ban kell hozza `ARG` (es `ENV`), kulonben a build nem latja akkor sem, ha a Coolify --build-arg-kent atadja.
 * Mert 2026-12-18: a GA4, a Google Ads, a Meta pixel azonositoja es a RUM aranya ARG nelkul allt.
 *
 * MIT OLVAS: a kirakat forrasaban (a tesztek nelkul) minden `process.env.NEV`, `env.NEV` es `env["NEV"]` hasznalatot, a
 * `.env.template` minden `NEV=` vagy `#NEV=` sorat, es a Dockerfile EPITO szakaszat (a `AS runner` elotti reszt).
 *
 * AMIT NEM LAT: a konstansen at olvasott nevet (`env[A2_KAPCSOLO]`: az `ACROPORA_A2_AKTIV` ilyen), ezeket a sablon kezzel nevezi meg.
 * MIT NEM MOND: azt, hogy egy valtozo leirasa jo, vagy hogy az alapertek helyes.
 */
const KIRAKAT = join(__dirname, "..", "..", "..")
const SABLON = join(KIRAKAT, ".env.template")
const DOCKERFILE = join(KIRAKAT, "Dockerfile")

/** Amit a kod olvas, de NEM a telepito dolga beallitani; mindegyik mellett az ok. */
export const NEM_A_SABLONBA: Record<string, string> = {
  NEXT_PHASE: "a Next sajat build-fazis jelzese",
  NEXT_RUNTIME: "a Next sajat futasi kornyezet-jelzese",
  SEO_BASE_URL: "csak a CI-ben futo SEO-meres cime (egy futo kirakat ellen)",
  NEXT_PUBLIC_VERCEL_URL: "a next-sitemap Vercel-maradvanya, a kepben nem fut",
  NEXT_PUBLIC_MEDUSA_PAYMENTS_ACCOUNT_ID:
    "Medusa Payments maradvany; a Stripe-kulcs tartaleka, nem hasznaljuk",
  NEXT_PUBLIC_MEDUSA_PAYMENTS_PUBLISHABLE_KEY:
    "Medusa Payments maradvany; a Stripe-kulcs tartaleka, nem hasznaljuk",
}

/** `NEXT_PUBLIC_*` nevek, amelyekhez NEM kell build-argumentum, mindegyik mellett az ok. */
export const NEM_KELL_ARG: Record<string, string> = {
  NEXT_PUBLIC_VERCEL_URL: "a next-sitemap Vercel-maradvanya, a kepben nem fut",
  NEXT_PUBLIC_MEDUSA_PAYMENTS_ACCOUNT_ID:
    "Medusa Payments maradvany, nem hasznaljuk",
  NEXT_PUBLIC_MEDUSA_PAYMENTS_PUBLISHABLE_KEY:
    "Medusa Payments maradvany, nem hasznaljuk",
}

/** Szerveroldali kapcsolok, amelyeket az EPITES olvas (elore epitett lapok, next.config fejlecei): nekik is ARG + ENV kell. */
export const EPITESKOR_IS_KELL: Record<string, string> = {
  ACROPORA_A2_AKTIV: "az elore epitett lapok fejlece",
  CSP_ERVENYESITES: "a next.config fejlecei",
  ACROPORA_OS_KEP_ORIGIN: "a next.config fejlecei",
  FOGYASZTOBARAT_REFERER: "az elore epitett jogi lapok letoltese",
}

const KIHAGY = new Set([
  "node_modules",
  ".next",
  "dist",
  ".git",
  "public",
  "coverage",
])
const FORRAS = /\.(ts|tsx|js|mjs|cjs)$/
const TESZT =
  /\.(spec|test)\.[tj]sx?$|vitest\.(setup|config)|\.config\.(ts|js|mjs)$/

function fajlok(dir: string): string[] {
  const ki: string[] = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (!KIHAGY.has(e.name)) ki.push(...fajlok(join(dir, e.name)))
    } else if (FORRAS.test(e.name) && !TESZT.test(e.name))
      ki.push(join(dir, e.name))
  }
  return ki
}

const OLVAS =
  /(?:process\.env|\benv)\.([A-Z][A-Z0-9_]{2,})|(?:process\.env|\benv)\[\s*["']([A-Z][A-Z0-9_]{2,})["']\s*\]/g

/** A kirakat forrasaban olvasott nevek, az elso olvaso fajllal. */
export function olvasottNevek(): Map<string, string> {
  const nevek = new Map<string, string>()
  const gyoker = readdirSync(KIRAKAT)
    .filter((f) => FORRAS.test(f) && !TESZT.test(f))
    .map((f) => join(KIRAKAT, f))
  for (const fajl of [...gyoker, ...fajlok(join(KIRAKAT, "src"))]) {
    for (const m of Array.from(readFileSync(fajl, "utf8").matchAll(OLVAS))) {
      const nev = m[1] ?? m[2]
      if (nev && !nevek.has(nev)) nevek.set(nev, fajl.slice(KIRAKAT.length + 1))
    }
  }
  return nevek
}

export function sablonNevek(): Set<string> {
  return new Set(
    Array.from(
      readFileSync(SABLON, "utf8").matchAll(/^#?\s*([A-Z][A-Z0-9_]+)=/gm),
    ).map((m) => m[1]!),
  )
}

/** A Dockerfile epito szakasza: a `AS runner` elotti resz. */
export function epitoSzakasz(): string {
  const szoveg = readFileSync(DOCKERFILE, "utf8")
  const i = szoveg.search(/^FROM .* AS runner/m)
  return i < 0 ? szoveg : szoveg.slice(0, i)
}

describe("a kirakat sablonja megnevezi, amit a kod olvas", () => {
  it("nincs olyan olvasott nev, ami hianyzik a sablonbol, a megindokoltakat kiveve", () => {
    const sablonban = sablonNevek()
    const hianyzik = Array.from(olvasottNevek())
      .filter(([nev]) => !sablonban.has(nev) && !(nev in NEM_A_SABLONBA))
      .map(([nev, fajl]) => `${nev} (olvassa: ${fajl})`)
    expect(hianyzik).toEqual([])
  })

  it("nem tart indoklast olyan nevhez, amit a kod mar nem olvas, vagy a sablon megnevez", () => {
    const olvasott = olvasottNevek()
    const sablonban = sablonNevek()
    const elavult = Object.keys(NEM_A_SABLONBA).filter(
      (n) => !olvasott.has(n) || sablonban.has(n),
    )
    expect(elavult).toEqual([])
  })

  it("megtalalja, amit keres (az olvasas nem vak)", () => {
    const olvasott = olvasottNevek()
    for (const nev of [
      "NEXT_PUBLIC_MEDUSA_BACKEND_URL",
      "KIRAKAT_VEDELEM",
      "ORDER_VIEW_SECRET",
      "CSP_ERVENYESITES",
    ])
      expect(olvasott.has(nev)).toBe(true)
  })
})

describe("a Dockerfile epito szakasza minden olvasott NEXT_PUBLIC_ valtozohoz ARG-ot es ENV-et ad", () => {
  it("nincs olyan olvasott NEXT_PUBLIC_ nev, amelyikhez hianyzik az ARG vagy az ENV, a megindokoltakat kiveve", () => {
    const epito = epitoSzakasz()
    const hianyos: string[] = []
    for (const [nev, fajl] of Array.from(olvasottNevek())) {
      if (!nev.startsWith("NEXT_PUBLIC_") || nev in NEM_KELL_ARG) continue
      const arg = new RegExp(`^ARG ${nev}(=.*)?$`, "m").test(epito)
      const env = new RegExp(`^ENV ${nev}=\\$${nev}$`, "m").test(epito)
      if (!arg || !env)
        hianyos.push(
          `${nev} (olvassa: ${fajl}; ARG ${arg ? "van" : "NINCS"}, ENV ${env ? "van" : "NINCS"})`,
        )
    }
    expect(hianyos).toEqual([])
  })

  it("a build altal olvasott szerveroldali kapcsolok is kapnak ARG-ot es ENV-et", () => {
    const sorok = epitoSzakasz().split("\n")
    const hianyos = Object.keys(EPITESKOR_IS_KELL).filter(
      (nev) =>
        !sorok.includes("ARG " + nev + "=") ||
        !sorok.includes("ENV " + nev + "=$" + nev),
    )
    expect(hianyos).toEqual([])
  })

  it("nem tart indoklast olyan nevhez, amit a kod mar nem olvas", () => {
    const olvasott = olvasottNevek()
    expect(Object.keys(NEM_KELL_ARG).filter((n) => !olvasott.has(n))).toEqual(
      [],
    )
  })
})
