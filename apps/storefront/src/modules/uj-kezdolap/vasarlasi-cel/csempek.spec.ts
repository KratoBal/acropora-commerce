import { describe, expect, it } from "vitest"

import { csempeKategoriak, egyszerusit } from "./csempek"

const k = (
  name: string,
  handle: string | null = name.toLowerCase().replace(/\s+/g, "-"),
) => ({
  id: `c_${handle ?? name}`,
  name,
  handle,
})
const kulcsok = (kategoriak: ReturnType<typeof k>[]) =>
  csempeKategoriak(kategoriak).map(
    (t) => `${t.csempe.kulcs}:${t.kategoria.handle}`,
  )

/**
 * A VASARLASI CEL CSEMPEI (A v2, acrobot 71662). MI PIROSIT: ha a csempe kitalalt kezelo helyett NEV szerint nem a bolt sajat kategoriajat talalna; ha az ekezet, a kisbetu vagy a nagybetu
 * megakadalyozna az egyezest (Lágy korall / LAGY KORALL); ha egy hasonlo nevu MARKA-kategoria (pl. "Aquaforest SPS ...") a pontos "SPS"-t kiszoritana vagy megelőzne; ha kategoria nelkuli
 * (handle-lel nem rendelkezo) elem csempe lenne; ha hianyzo kategoriahoz csempe maradna; ha a csempek sorrendje a mockupe (kezdo, lagy, SPS, LPS, nano, halak) helyett elcsuszna.
 */
describe("egyszerusit", () => {
  it("lowercases and strips accents", () => {
    expect(egyszerusit("  Lágy Korall ")).toBe("lagy korall")
    expect(egyszerusit("Nano akváriumok")).toBe("nano akvariumok")
  })
})

describe("csempeKategoriak", () => {
  it("each tile finds its category by name, in the mockup's order", () => {
    expect(
      kulcsok([
        k("Halak", "halak"),
        k("Nano akváriumok", "nano-akvariumok"),
        k("LPS", "lps"),
        k("SPS", "sps"),
        k("Lágy korallok", "lagy-korallok"),
        k("Kezdő tengeri akvárium szettek", "kezdo-szettek"),
      ]),
    ).toEqual([
      "kezdo:kezdo-szettek",
      "lagy:lagy-korallok",
      "sps:sps",
      "lps:lps",
      "nano:nano-akvariumok",
      "halak:halak",
    ])
  })

  it("a brand category with SPS in its name does not take the SPS tile; only the exact name does", () => {
    expect(
      kulcsok([k("Aquaforest SPS táp", "af-sps"), k("SPS", "sps")]),
    ).toEqual(["sps:sps"])
    expect(kulcsok([k("Aquaforest SPS táp", "af-sps")])).toEqual([])
  })

  it("the aquarium sets category serves the beginner tile when there is no 'kezdő' category (the exact 'Akváriumok' set first)", () => {
    expect(
      kulcsok([
        k("Akvárium szettek - Termékek", "szettek-termekek"),
        k("Akvárium szettek - Akváriumok", "szettek-akvariumok"),
      ]),
    ).toEqual(["kezdo:szettek-akvariumok"])
  })

  it("a missing category leaves its tile out, and a category without a handle is not used", () => {
    expect(kulcsok([k("Halak", "halak")])).toEqual(["halak:halak"])
    expect(kulcsok([k("Halak", null)])).toEqual([])
    expect(kulcsok([])).toEqual([])
  })

  it("matches regardless of case and accents (the real tree's spelling is not guessed)", () => {
    expect(kulcsok([k("LÁGY KORALL", "x")])).toEqual(["lagy:x"])
  })
})
