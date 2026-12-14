import { describe, expect, it } from "vitest"

import { CSEMPEK, csempeKategoriak } from "./csempek"

const k = (name: string, handle: string | null) => ({
  id: `c_${handle ?? name}`,
  name,
  handle,
})
const kulcsok = (kategoriak: ReturnType<typeof k>[]) =>
  csempeKategoriak(kategoriak).map(
    (t) => `${t.csempe.kulcs}:${t.kategoria.handle}`,
  )

/**
 * A VASARLASI CEL CSEMPEI (A v2, acrobot 71662, 71823). MI PIROSIT: ha a csempe NEV szerint talalna kategoriat (a valodi fa "Akvarium szettek - Akvariumok" nevu, EDESVIZI kategoriaja vette el a kezdo csempet, merve); ha egy hasonlo nevu MARKA-kategoria
 * (pl. "Aquaforest SPS ...") a pontos kezelo helyett csempe lenne; ha kategoria nelkuli (handle nelkuli) elem csempe lenne; ha hianyzo kategoriahoz csempe maradna; ha egy kategoria nelkuli csempe (lagy, LPS) kitalalt kezelot kapna;
 * ha a csempek sorrendje a mockupe (kezdo, lagy, SPS, LPS, nano, halak) helyett elcsuszna.
 */
describe("csempeKategoriak", () => {
  it("each tile finds its category by HANDLE, in the mockup's order; the two categories the live tree lacks leave their tiles out", () => {
    expect(
      kulcsok([
        k("Halak", "halak"),
        k("Nano akváriumok", "nano-akvariumok"),
        k("SPS", "sps"),
        k("Akvárium szettek - Termékek", "akvarium-szettek-termekek"),
      ]),
    ).toEqual([
      "kezdo:akvarium-szettek-termekek",
      "sps:sps",
      "nano:nano-akvariumok",
      "halak:halak",
    ])
  })

  it("the freshwater 'Akvárium szettek - Akváriumok' does NOT serve the beginner tile (it did, by name)", () => {
    expect(
      kulcsok([
        k("Akvárium szettek - Akváriumok", "akvarium-szettek-akvariumok"),
      ]),
    ).toEqual([])
    expect(
      kulcsok([
        k("Akvárium szettek - Akváriumok", "akvarium-szettek-akvariumok"),
        k("Akvárium szettek - Termékek", "akvarium-szettek-termekek"),
      ]),
    ).toEqual(["kezdo:akvarium-szettek-termekek"])
  })

  it("a brand category with SPS in its name does not take the SPS tile, whatever its name", () => {
    expect(
      kulcsok([k("SPS", "af-sps"), k("Aquaforest SPS táp", "af-sps-tap")]),
    ).toEqual([])
    expect(
      kulcsok([k("Aquaforest SPS táp", "af-sps"), k("SPS", "sps")]),
    ).toEqual(["sps:sps"])
  })

  it("a missing category leaves its tile out, and a category without a handle is not used", () => {
    expect(kulcsok([k("Halak", "halak")])).toEqual(["halak:halak"])
    expect(kulcsok([k("Halak", null)])).toEqual([])
    expect(kulcsok([])).toEqual([])
  })

  it("the tiles that have no category yet (soft coral, LPS) carry no invented handle, and every other tile names its handles", () => {
    expect(
      CSEMPEK.filter((c) => c.handlek.length === 0).map((c) => c.kulcs),
    ).toEqual(["lagy", "lps"])
    expect(CSEMPEK.map((c) => c.kulcs)).toEqual([
      "kezdo",
      "lagy",
      "sps",
      "lps",
      "nano",
      "halak",
    ])
  })
})
