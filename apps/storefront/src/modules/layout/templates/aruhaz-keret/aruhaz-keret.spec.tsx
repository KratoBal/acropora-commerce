// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest"

/*
  A KIRAKAT KERETE (2026-10-26, Balazs: minden aloldalon a kezdolap fejlece es
  lablece). MI PIROSIT: ha a keret a regi fejlecet (`templates/nav`) hozza
  vissza; ha a fejlec nem a szerkesztheto kezdolap-tartalmat kapja; ha a lablec
  vagy a gyerek tartalom kimarad; ha a keret sutit olvas (az osszes lap
  dinamikus lenne, FE-7).
*/
const suti = vi.hoisted(() => ({ olvasasok: 0 }))
vi.mock("server-only", () => ({}))
vi.mock("next/headers", () => ({
  cookies: async () => {
    suti.olvasasok++
    return { get: () => undefined }
  },
  headers: async () => {
    suti.olvasasok++
    return new Headers()
  },
}))

const adat = vi.hoisted(() => ({ tartalom: vi.fn(async () => null) }))
vi.mock("@lib/data/kezdolap-tartalom", () => ({
  kezdolapTartalom: adat.tartalom,
}))
vi.mock("@modules/kezdolap/fejlec", () => ({ default: () => null }))
vi.mock("@modules/uj-kezdolap/fejlec", () => ({ default: () => null }))
vi.mock("@modules/layout/templates/footer", () => ({ default: () => null }))
vi.mock("@modules/layout/components/kosar-allapot", () => ({
  KosarAllapotProvider: () => null,
}))
vi.mock("@modules/layout/components/kosar-allapot/kosar-sziget", () => ({
  default: () => null,
}))
const regiFejlec = vi.hoisted(() => ({ hivas: 0 }))
vi.mock("@modules/layout/templates/nav", () => ({
  default: () => {
    regiFejlec.hivas++
    return null
  },
}))

import KezdolapFejlec from "@modules/kezdolap/fejlec"
import UjFejlec from "@modules/uj-kezdolap/fejlec"
import Footer from "@modules/layout/templates/footer"
import Nav from "@modules/layout/templates/nav"
import AruhazKeret from "."

type Elem = {
  type: unknown
  props: { children?: unknown } & Record<string, unknown>
}

function bejar(elem: unknown, ki: Elem[] = []): Elem[] {
  if (Array.isArray(elem)) {
    for (const gyerek of elem) bejar(gyerek, ki)
    return ki
  }
  if (elem && typeof elem === "object" && "type" in elem) {
    const e = elem as Elem
    ki.push(e)
    bejar(e.props.children, ki)
  }
  return ki
}

describe("a kirakat kerete", () => {
  it("a kezdőlap fejlécét és a közös láblécet adja, a régi fejléc nélkül, a gyerekkel", async () => {
    const fa = bejar(
      await AruhazKeret({ children: "tartalom", countryCode: "hu" }),
    )
    const fejlec = fa.find((e) => e.type === KezdolapFejlec)
    expect(fejlec?.props.countryCode).toBe("hu")
    expect(fa.some((e) => e.type === Footer)).toBe(true)
    expect(fa.some((e) => e.type === Nav)).toBe(false)
    expect(JSON.stringify(fa.map((e) => e.props.children))).toContain(
      "tartalom",
    )
    expect(adat.tartalom).toHaveBeenCalledTimes(1)
  })

  /*
    A NYELV AZ ELSO UTVONAL-SZEGMENSBOL JON, ES A KERET VISZI A FEJLECNEK ES A
    LABLECNEK. MI PIROSIT: ha a keret nem adja tovabb a szegmenst a lablecnek
    (az angol lap magyar lablecet kap), vagy a fejlec szovegeit nem a lap
    nyelvén kerdezi le.
  */
  it("az angol szegmens angol fejléc-szövegeket és a szegmenst a láblécnek adja, a magyar magyart", async () => {
    for (const [szegmens, savSzoveg] of [
      ["en-hu", "Open: Tue–Fri 10:00–18:00, Sat 10:00–14:00"],
      ["hu", "Nyitva: Kedd-Péntek 10-18, Szombat 10-14"],
    ] as const) {
      const fa = bejar(
        await AruhazKeret({ children: "x", countryCode: szegmens }),
      )
      const fejlec = fa.find((e) => e.type === KezdolapFejlec)
      const s = fejlec?.props.s as { szoveg: (kulcs: string) => string }
      expect(s.szoveg("fejlec.sav.3")).toBe(savSzoveg)
      expect(fa.find((e) => e.type === Footer)?.props.countryCode).toBe(
        szegmens,
      )
    }
  })

  it("sütit nem olvas", async () => {
    await AruhazKeret({ children: null, countryCode: "hu" })
    expect(suti.olvasasok).toBe(0)
    expect(regiFejlec.hivas).toBe(0)
  })
})

/**
 * AZ A V2 FEJLEC A KAPCSOLO MOGOTT, MINDEN PUBLIKUS OLDALON (acrobot 71799). MI PIROSIT: ha a kapcsolo nelkul az uj fejlec jonne (a regi oldalak valtoznanak); ha a pontos `true` mellett a regi fejlec maradna
 * (sotet kek fooldal, vilagos kategoria-oldal: vegyes arculat); ha `1` vagy `TRUE` bekapcsolna; ha az uj fejlec mas parametereket kapna, mint a regi (a szerkesztheto szovegek es az orszag).
 */
describe("a kirakat kerete az A v2 kapcsoloval", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("without the switch, and with a wrong value, the old header and not the new one", async () => {
    for (const ertek of [undefined, "1", "TRUE", "false", ""]) {
      if (ertek !== undefined) vi.stubEnv("ACROPORA_A2_AKTIV", ertek)
      const fa = bejar(await AruhazKeret({ children: "x", countryCode: "hu" }))
      expect(fa.some((e) => e.type === KezdolapFejlec)).toBe(true)
      expect(fa.some((e) => e.type === UjFejlec)).toBe(false)
    }
  })

  it("with the exact `true` the A v2 header, not the old one, with the same two parameters", async () => {
    vi.stubEnv("ACROPORA_A2_AKTIV", "true")
    const fa = bejar(await AruhazKeret({ children: "x", countryCode: "en-hu" }))
    const fejlec = fa.find((e) => e.type === UjFejlec)
    expect(fejlec?.props.countryCode).toBe("en-hu")
    expect(
      (fejlec?.props.s as { szoveg: (k: string) => string }).szoveg(
        "fejlec.sav.3",
      ),
    ).toBe("Open: Tue–Fri 10:00–18:00, Sat 10:00–14:00")
    expect(fa.some((e) => e.type === KezdolapFejlec)).toBe(false)
    expect(fa.some((e) => e.type === Footer)).toBe(true)
  })
})
