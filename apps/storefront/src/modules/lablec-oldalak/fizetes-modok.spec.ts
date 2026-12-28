import { describe, expect, it } from "vitest"

import type { FizetesAdatok } from "./fizetes-lap"
import { fizetesMetaLeiras, modNeve, utanvetLeiras } from "./fizetes-modok"
import { ATVETELI_MODOK } from "./fizetesi-tajekoztato"

const COD = ["ONLINE_CARD", "COD"]
const MIND = [
  "GLS_HOME",
  "GLS_POINT",
  "GLS_HEAVY_HOME",
  "GLS_HEAVY_POINT",
  "FOXPOST",
]
/** The shop's answer when exactly these options are on offer: the backend lists a role only while one of its options is. */
const bolt = (
  kinalt: string[],
  extra: Partial<FizetesAdatok> = {},
): FizetesAdatok => {
  const sor = (role: "GLS_NORMAL" | "FOXPOST" | "GLS_HEAVY", ...m: string[]) =>
    m.some((x) => kinalt.includes(x))
      ? [{ role, amount_huf: 1000, free_from_huf: null }]
      : []
  return {
    normal: [
      ...sor("GLS_NORMAL", "GLS_HOME", "GLS_POINT"),
      ...sor("FOXPOST", "FOXPOST"),
    ],
    nehez: sor("GLS_HEAVY", "GLS_HEAVY_HOME", "GLS_HEAVY_POINT"),
    utanvetDijHuf: 450,
    fizetes: { GLS_NORMAL: COD, FOXPOST: COD, GLS_HEAVY: COD },
    kinaltModok: kinalt,
    ...extra,
  }
}
const nelkul = (...ki: string[]) => MIND.filter((m) => !ki.includes(m))

// a GLS point's clause (acrobot 85097): what the chosen point accepts
const PONT =
  "készpénzzel vagy bankkártyával, attól függően, hogy a választott pont melyiket fogadja el"
const TELJES = `A csomag átvételekor fizeted: a GLS futárnál bankkártyával vagy készpénzzel, a Foxpost csomagautomatánál bankkártyával, a GLS csomagponton pedig ${PONT}.`
const TELJES_META =
  "Fizetési módok az Acropora webshopban: bankkártya online, utánvét futárnál, csomagponton vagy automatánál, és fizetés az üzletben személyes átvételkor."

/**
 * WHAT TURNS THIS RED: a switched-off carrier still promised in the sentence or the search description; the approved wording changed while everything is on offer;
 * cash promised at a point; a place named whose role has no cash on delivery in the rule table; the shared GLS name while only one of the two is on offer.
 */
describe("utanvetLeiras and fizetesMetaLeiras", () => {
  it("everything on offer, no answer, or an older backend: the approved wording, letter for letter", () => {
    for (const adatok of [
      bolt(MIND),
      null,
      bolt(MIND, { kinaltModok: null }),
    ]) {
      expect(utanvetLeiras(adatok)).toBe(TELJES)
      expect(fizetesMetaLeiras(adatok)).toBe(TELJES_META)
    }
  })

  it.each([
    [
      "Foxpost off",
      bolt(nelkul("FOXPOST")),
      `a GLS futárnál bankkártyával vagy készpénzzel, a GLS csomagponton pedig ${PONT}`,
      "futárnál vagy csomagponton",
    ],
    [
      "Foxpost off, older backend (only its line is gone)",
      bolt(nelkul("FOXPOST"), { kinaltModok: null }),
      `a GLS futárnál bankkártyával vagy készpénzzel, a GLS csomagponton pedig ${PONT}`,
      "futárnál vagy csomagponton",
    ],
    [
      "both GLS points off",
      bolt(nelkul("GLS_POINT", "GLS_HEAVY_POINT")),
      "a GLS futárnál bankkártyával vagy készpénzzel, a Foxpost csomagautomatánál bankkártyával",
      "futárnál vagy automatánál",
    ],
    [
      "both GLS couriers off",
      bolt(nelkul("GLS_HOME", "GLS_HEAVY_HOME")),
      `a Foxpost csomagautomatánál bankkártyával, a GLS csomagponton pedig ${PONT}`,
      "csomagponton vagy automatánál",
    ],
    [
      "only the courier of heavy goods",
      bolt(["GLS_HEAVY_HOME"]),
      "a GLS futárnál bankkártyával vagy készpénzzel",
      "futárnál",
    ],
    [
      "Foxpost on offer, but without cash on delivery in the table",
      bolt(MIND, {
        fizetes: { GLS_NORMAL: COD, FOXPOST: ["ONLINE_CARD"], GLS_HEAVY: COD },
      }),
      `a GLS futárnál bankkártyával vagy készpénzzel, a GLS csomagponton pedig ${PONT}`,
      "futárnál vagy csomagponton",
    ],
    [
      "only the GLS points",
      bolt(["GLS_POINT"]),
      `a GLS csomagponton ${PONT}`,
      "csomagponton",
    ],
  ])("%s: that place is left out", (_nev, adatok, mondat, meta) => {
    expect(utanvetLeiras(adatok)).toBe(
      `A csomag átvételekor fizeted: ${mondat}.`,
    )
    expect(fizetesMetaLeiras(adatok)).toContain(`online, utánvét ${meta}, és`)
  })

  it("no delivery at all: neither text names a place", () => {
    expect(utanvetLeiras(bolt([]))).toBe("A csomag átvételekor fizeted.")
    expect(fizetesMetaLeiras(bolt([]))).toBe(
      "Fizetési módok az Acropora webshopban: bankkártya online és fizetés az üzletben személyes átvételkor.",
    )
  })
})

describe("modNeve", () => {
  const nev = (szerep: string, adatok: FizetesAdatok | null) =>
    modNeve(
      ATVETELI_MODOK.find((m) => m.szerep === szerep)!,
      adatok,
    )

  it("the GLS row carries both names only while both are on offer or unknown", () => {
    const kozos = "GLS házhozszállítás és csomagpont"
    expect(nev("GLS_NORMAL", bolt(MIND))).toBe(kozos)
    expect(nev("GLS_NORMAL", null)).toBe(kozos)
    expect(nev("GLS_NORMAL", bolt(MIND, { kinaltModok: null }))).toBe(kozos)
    expect(nev("GLS_NORMAL", bolt(nelkul("GLS_POINT")))).toBe(
      "GLS házhozszállítás",
    )
    expect(nev("GLS_NORMAL", bolt(nelkul("GLS_HOME")))).toBe("GLS csomagpont")
  })

  it("the other rows keep their one name", () => {
    expect(nev("FOXPOST", bolt(MIND))).toBe("Foxpost csomagautomata")
    expect(nev("GLS_HEAVY", bolt(["GLS_HEAVY_HOME"]))).toBe(
      "Nehéz áru GLS-szel (nagy súlyú termékek)",
    )
  })
})
