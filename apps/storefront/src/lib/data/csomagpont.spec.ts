import { afterEach, describe, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({ client: { fetch: vi.fn() } }))
vi.mock("@lib/config", () => ({ sdk }))
// the visitor's address, as Traefik writes it (x-real-ip); null: no header
const latogato = vi.hoisted(() => ({ ip: null as string | null }))
vi.mock("next/headers", () => ({
  headers: async () => ({
    get: (nev: string) => (nev === "x-real-ip" ? latogato.ip : null),
  }),
}))

import { foxpostSzallitasiAdat, mplSzallitasiAdat } from "@lib/util/csomagpont"
import { MPL_PONT_KORLAT } from "@lib/util/vendeg-korlat"

import {
  retrieveGlsModok,
  retrieveGlsOptions,
  retrieveMplModok,
  searchFoxpostPickupPoints,
  searchGlsPickupPoints,
  searchMplPickupPoints,
} from "./csomagpont"

afterEach(() => vi.clearAllMocks())

const PONT = {
  id: "HU1",
  name: "FOXPOST A-BOX Gödöllő",
  address: "2100 Gödöllő, Fő tér 1.",
  zip: "2100",
  city: "Gödöllő",
  opening_hours: {},
  latitude: 47.6,
  longitude: 19.3,
}

/**
 * A CSOMAGPONT-KERESES (P4-1). MI PIROSIT: ha ures keresesre a teljes listat
 * kerne le; ha nem a keresot hivja a keresessel es a limittel; ha egy nem
 * elerheto vagy hibazo Foxpost elerhetonek latszik; ha a szallitasi mod adata
 * nem abban az alakban megy, amit a backend ellenoriz.
 */
describe("a Foxpost-csomagpont keresése", () => {
  it("üres keresésre nem kérdez", async () => {
    expect(await searchFoxpostPickupPoints("  ")).toEqual({
      elerheto: false,
      pontok: [],
      talalat: 0,
    })
    expect(sdk.client.fetch).not.toHaveBeenCalled()
  })

  it("a keresőt hívja a kereséssel és a limittel, és a pont öt mezőjét adja", async () => {
    sdk.client.fetch.mockResolvedValue({
      available: true,
      pickup_points: [PONT],
      count: 7,
    })
    const valasz = await searchFoxpostPickupPoints(" gödöllő ", 5)
    const [ut, opciok] = sdk.client.fetch.mock.calls[0]
    expect(ut).toBe("/store/foxpost/pickup-points")
    expect(opciok).toMatchObject({
      method: "GET",
      query: { q: "gödöllő", limit: 5 },
    })
    expect(valasz).toEqual({
      elerheto: true,
      pontok: [
        {
          id: "HU1",
          name: "FOXPOST A-BOX Gödöllő",
          address: "2100 Gödöllő, Fő tér 1.",
          zip: "2100",
          city: "Gödöllő",
        },
      ],
      talalat: 7,
    })
  })

  it("nem beállított Foxpostnál nem elérhető", async () => {
    sdk.client.fetch.mockResolvedValue({
      available: false,
      reason: "missing_configuration",
    })
    expect((await searchFoxpostPickupPoints("budapest")).elerheto).toBe(false)
  })

  it("hibánál (a lista nem érhető el, 503) sem elérhető, és nem dob", async () => {
    sdk.client.fetch.mockRejectedValue(new Error("Service Unavailable"))
    expect((await searchFoxpostPickupPoints("budapest")).elerheto).toBe(false)
  })

  it("a szállítási mód adata a backend által ellenőrzött alak", () => {
    expect(foxpostSzallitasiAdat("HU1")).toEqual({
      foxpost_pickup_point: { id: "HU1", source: "fallback" },
    })
  })
})

/**
 * A GLS-CSOMAGPONT KERESÉSE (P4). MI PIROSIT: ha nem a mód azonosítójával
 * kérdez; ha a cím nem a Foxposthoz hasonló alakban jön (irányítószámmal elöl);
 * ha a GLS-módok listájának hibája eltöri a pénztárt.
 */
describe("a GLS-csomagpont keresése", () => {
  it("a mód azonosítójával kérdez, és a címet irányítószámmal elöl adja", async () => {
    sdk.client.fetch.mockResolvedValue({
      available: true,
      pickup_points: [
        {
          id: "SHOP1",
          name: "Bolt",
          zip: "2100",
          city: "Gödöllő",
          address: "Fő tér 1.",
        },
      ],
      count: 1,
    })
    const valasz = await searchGlsPickupPoints(" 2100 ", "so_gls")
    const [ut, opciok] = sdk.client.fetch.mock.calls[0]
    expect(ut).toBe("/store/gls/pickup-points")
    // az üzemen kívüli pont is jön: a lista letiltva mutatja
    expect(opciok).toMatchObject({
      query: {
        q: "2100",
        option_id: "so_gls",
        limit: 20,
        include_unavailable: "true",
      },
    })
    expect(valasz.pontok[0]).toEqual({
      id: "SHOP1",
      name: "Bolt",
      address: "2100 Gödöllő, Fő tér 1.",
      zip: "2100",
      city: "Gödöllő",
      variant: "GLS ParcelShop",
      tipus_logo: "/images/gls-csomagpont.png",
      reszletek: "",
      nem_valaszthato: false,
      figyelmeztetes: null,
    })
  })

  // a82ed229: the cart goes along only when given; without it the old query stays, so an old backend still answers
  it("a kosárral kérdez, ha megkapta; nélküle a régi alakban", async () => {
    sdk.client.fetch.mockResolvedValue({
      available: true,
      pickup_points: [],
      count: 0,
    })
    await searchGlsPickupPoints("2100", "so_gls", 20, "hu", "cart_1")
    expect(sdk.client.fetch.mock.calls[0][1].query).toMatchObject({
      cart_id: "cart_1",
    })
    await searchGlsPickupPoints("2100", "so_gls")
    expect("cart_id" in sdk.client.fetch.mock.calls[1][1].query).toBe(false)
  })

  it("a pont fajtája, nyitvatartása, jellemzői és telítettsége a sorba kerül", async () => {
    sdk.client.fetch.mockResolvedValue({
      available: true,
      pickup_points: [
        {
          id: "L1",
          name: "GLS Automata",
          zip: "2100",
          city: "Gödöllő",
          address: "Piac 2.",
          type: "parcel-locker",
          hours: [1, 2, 3, 4, 5, 6, 7].map((day) => ({
            day,
            from: "00:00",
            to: "24:00",
          })),
          features: ["acceptsCard", "delivery"],
          has_wheelchair_access: true,
          locker_saturation: "outOfOrder",
        },
        {
          id: "L2",
          name: "Tele",
          zip: "2100",
          city: "Gödöllő",
          address: "Fő tér 1.",
          type: "parcel-locker",
          locker_saturation: "highVolume",
        },
      ],
      count: 2,
    })
    const [rossz, tele] = (await searchGlsPickupPoints("2100", "so_gls")).pontok
    expect(rossz).toMatchObject({
      variant: "GLS Automata",
      tipus_logo: "/images/gls-automata.png",
      reszletek: "0–24 · bankkártya · akadálymentes",
      nem_valaszthato: true,
      figyelmeztetes: "Jelenleg nem választható.",
    })
    expect(tele).toMatchObject({
      nem_valaszthato: false,
      figyelmeztetes: "Magas kihasználtság: a kézbesítés hosszabb lehet.",
    })
  })

  /**
   * A KERESÉS A LAP NYELVÉN VÁLASZOL: a szerver-művelet a mondatokat (jellemzők,
   * figyelmeztetés, nyitvatartás-napok) a kapott nyelven írja, mert a böngésző
   * azt már csak kirajzolja. A pont neve és a cím a GLS adata, az nem fordul.
   */
  it("angol nyelven a jellemzők, a napok és a figyelmeztetés angol", async () => {
    sdk.client.fetch.mockResolvedValue({
      available: true,
      pickup_points: [
        {
          id: "L1",
          name: "GLS Automata",
          zip: "2100",
          city: "Gödöllő",
          address: "Piac 2.",
          type: "parcel-shop",
          hours: [1, 2, 3, 4, 5].map((day) => ({
            day,
            from: "08:00",
            to: "17:00",
          })),
          features: ["acceptsCard"],
          locker_saturation: "highVolume",
        },
      ],
      count: 1,
    })
    const [pont] = (await searchGlsPickupPoints("2100", "so_gls", 20, "en"))
      .pontok
    expect(pont).toMatchObject({
      name: "GLS Automata",
      reszletek: "Mon–Fri 8–17 · card payment",
      figyelmeztetes: "High load: delivery may take longer.",
    })
  })

  it("a GLS-módok hibája üres listát ad, nem dob", async () => {
    sdk.client.fetch.mockRejectedValue(new Error("503"))
    expect(await retrieveGlsOptions()).toEqual([])
    expect(await retrieveGlsModok()).toEqual({ pont: [], haz: [] })
  })

  it("a csomagpontos és a házhoz szállító GLS-módok együtt jönnek", async () => {
    sdk.client.fetch.mockResolvedValue({
      options: [{ option_id: "so_pont", heavy: false }],
      home_options: [{ option_id: "so_haz", heavy: false }],
    })
    expect(await retrieveGlsModok()).toEqual({
      pont: [{ option_id: "so_pont", heavy: false }],
      haz: [{ option_id: "so_haz", heavy: false }],
    })
  })
})

/**
 * AZ MPL (0588e52b). MI PIROSIT: ha ures keresesre kerdez; ha nem a modot kuldi (a fajtat a hatter a modbol donti el), vagy
 * fajtat kuld a bongeszobol; ha a cim nem iranyitoszammal kezdodik, mint a tobbie; ha Packli-fiok nelkul vagy hibanal
 * elerhetonek latszik; ha a mod adata nem az az alak, amit a hatter ellenoriz; ha a modok hibanal nem uresek.
 */
describe("az MPL-pont keresése", () => {
  it("üres keresésre nem kérdez", async () => {
    expect(await searchMplPickupPoints(" ", "so_posta")).toEqual({
      elerheto: false,
      pontok: [],
      talalat: 0,
    })
    expect(sdk.client.fetch).not.toHaveBeenCalled()
  })

  it("a móddal és a kereséssel kérdez, fajtát nem küld, és a címet irányítószámmal kezdi", async () => {
    sdk.client.fetch.mockResolvedValue({
      available: true,
      pickup_points: [
        {
          id: "501",
          kind: "postapont",
          name: "Gödöllő 1 posta",
          zip: "2100",
          city: "Gödöllő",
          address: "Kossuth L. u. 18.",
        },
      ],
      count: 3,
    })
    const valasz = await searchMplPickupPoints(" gödöllő ", "so_posta", 5)
    const [ut, opciok] = sdk.client.fetch.mock.calls[0]
    expect(ut).toBe("/store/mpl/pickup-points")
    expect(opciok.query).toEqual({
      q: "gödöllő",
      option_id: "so_posta",
      limit: 5,
    })
    expect(valasz).toEqual({
      elerheto: true,
      pontok: [
        {
          id: "501",
          name: "Gödöllő 1 posta",
          address: "2100 Gödöllő, Kossuth L. u. 18.",
          zip: "2100",
          city: "Gödöllő",
        },
      ],
      talalat: 3,
    })
  })

  it("Packli-fiók nélkül vagy hibánál nem elérhető", async () => {
    sdk.client.fetch.mockResolvedValueOnce({
      available: false,
      reason: "not_configured",
    })
    expect((await searchMplPickupPoints("2100", "so_posta")).elerheto).toBe(
      false,
    )
    sdk.client.fetch.mockRejectedValueOnce(new Error("503"))
    expect((await searchMplPickupPoints("2100", "so_posta")).elerheto).toBe(
      false,
    )
  })

  it("a mód adata a pont azonosítója és az irányítószáma, név és cím nélkül", () => {
    expect(mplSzallitasiAdat("501", "1062")).toEqual({
      mpl_pickup_point: { id: "501", zip: "1062" },
    })
    expect(mplSzallitasiAdat("501")).toEqual({
      mpl_pickup_point: { id: "501" },
    })
  })

  it("a módok a /store/mpl válaszából jönnek, hibánál üresek", async () => {
    sdk.client.fetch.mockResolvedValueOnce({
      options: [{ option_id: "so_posta", kind: "postapont" }],
      home_options: [{ option_id: "so_haz" }],
    })
    expect(await retrieveMplModok()).toEqual({
      pont: [{ option_id: "so_posta", kind: "postapont" }],
      haz: [{ option_id: "so_haz" }],
    })
    expect(sdk.client.fetch.mock.calls[0][0]).toBe("/store/mpl")
    sdk.client.fetch.mockRejectedValueOnce(new Error("x"))
    expect(await retrieveMplModok()).toEqual({ pont: [], haz: [] })
  })
})

/*
  A LÁTOGATÓNKÉNTI KORLÁT AZ MPL-KERESÉSEN (0588e52b, barracuda #978). MI PIROSÍT: egy látogató korlát nélkül keres (minden új
  városnév egy Posta-hívás); a korlát nem látogatónként, hanem közösen számol (egy látogató mindenkit kizárna); fejléc nélkül
  közös kulcsra esik.
*/
describe("az MPL-keresés látogatónkénti korlátja", () => {
  const talal = { available: true, pickup_points: [], count: 0 }

  it("egy látogató a keretig keres, utána a bolt nem kap kérést; egy másik látogató közben keres", async () => {
    sdk.client.fetch.mockResolvedValue(talal)
    latogato.ip = "203.0.113.7"
    for (let i = 0; i < MPL_PONT_KORLAT.max; i++)
      expect(
        (await searchMplPickupPoints(`varos${i}`, "so_posta")).elerheto,
      ).toBe(true)
    // a korlát nem betöltési hiba: a választó mást ír ki rá
    expect(await searchMplPickupPoints("tobb", "so_posta")).toEqual({
      elerheto: false,
      pontok: [],
      talalat: 0,
      tulSok: true,
    })
    expect(sdk.client.fetch).toHaveBeenCalledTimes(MPL_PONT_KORLAT.max)
    latogato.ip = "198.51.100.9"
    expect((await searchMplPickupPoints("masik", "so_posta")).elerheto).toBe(
      true,
    )
    // fejléc nélkül nincs közös kulcs: nem számol
    latogato.ip = null
    for (let i = 0; i < MPL_PONT_KORLAT.max + 2; i++)
      await searchMplPickupPoints(`fej${i}`, "so_posta")
    expect(sdk.client.fetch).toHaveBeenCalledTimes(
      MPL_PONT_KORLAT.max + 1 + MPL_PONT_KORLAT.max + 2,
    )
    latogato.ip = null
  })

  it("a háttér 429-e is „túl sok”, más hibája betöltési hiba", async () => {
    latogato.ip = null
    sdk.client.fetch.mockRejectedValueOnce({ status: 429 })
    expect((await searchMplPickupPoints("Szeged", "so_posta")).tulSok).toBe(
      true,
    )
    sdk.client.fetch.mockRejectedValueOnce({ status: 503 })
    expect(
      (await searchMplPickupPoints("Szeged", "so_posta")).tulSok,
    ).toBeUndefined()
  })
})
