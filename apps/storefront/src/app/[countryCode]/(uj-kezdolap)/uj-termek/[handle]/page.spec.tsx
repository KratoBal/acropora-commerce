import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({
  termekLapTorzs: vi.fn(),
  regiMetaadat: vi.fn(),
}))
vi.mock("@modules/products/templates/termek-lap-torzs", () => ({
  termekLapTorzs: adat.termekLapTorzs,
}))
vi.mock("../../../(main)/termek/[handle]/page", () => ({
  generateMetadata: adat.regiMetaadat,
}))

import UjTermekOldal, { generateMetadata, generateStaticParams } from "./page"

beforeEach(() => {
  adat.termekLapTorzs.mockReset().mockResolvedValue("torzs")
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const params = { countryCode: "hu", handle: "aquaforest-reef-salt" }

/**
 * AZ A V2 TERMEKOLDAL UTVONALA (acrobot 71510, az atkapcsolas: 71576). MI PIROSIT: ha a metaadat nem a REGI oldale lenne (a kanonikus cim a vegleges
 * `/termek/{handle}` cim, mindket allapotban); ha az utvonal sajat meta `robots` cimket tenne ki (az atkapcsolas utan a gyorsitotarazott HTML-ben maradna: az
 * indexeles a middleware fejlece); ha a kapcsolo nelkul a strukturalt adat bekerulne (a ki nem indexelt elonezet a vegleges cimet allitana a sajatjanak),
 * vagy kapcsolo mellett kimaradna (az atkapcsolt lap nem veszithet strukturalt adatot); ha nem a regi lap-torzset hasznalna; ha a build elore legyartana.
 */
describe("az uj termekoldal utvonala", () => {
  it("its metadata is the old page's own function, with no robots tag of its own", async () => {
    expect(generateMetadata).toBe(adat.regiMetaadat)
  })

  it("renders the existing body with the A look; no structured data while the switch is off", async () => {
    expect(await UjTermekOldal({ params: Promise.resolve(params) })).toBe(
      "torzs",
    )
    expect(adat.termekLapTorzs).toHaveBeenCalledWith(params, undefined, {
      strukturaltAdat: false,
      arculat: "a2",
    })
  })

  it("with the switch on the page carries structured data (it IS the product page then)", async () => {
    vi.stubEnv("ACROPORA_A2_AKTIV", "true")
    await UjTermekOldal({ params: Promise.resolve(params) })
    expect(adat.termekLapTorzs).toHaveBeenCalledWith(params, undefined, {
      strukturaltAdat: true,
      arculat: "a2",
    })
  })

  it("builds nothing ahead of time", async () => {
    expect(await generateStaticParams()).toEqual([])
  })
})
