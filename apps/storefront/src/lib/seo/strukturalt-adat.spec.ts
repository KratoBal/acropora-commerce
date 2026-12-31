import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

import {
  elerhetosegSchema,
  ervenyesGtin,
  SZALLITASI_IDO_NAP,
  hasznaltE,
  jsonLdSzoveg,
  cikkLd,
  markaLd,
  morzsaLd,
  opcioTulajdonsag,
  szervezetLd,
  termekCsoportLd,
  termekLd,
  valtozatGtin,
  webhelyLd,
  type TermekLdBemenet,
} from "./strukturalt-adat"

const ALAP = "https://kirakat.example.test"

/*
  A STRUKTURALT ADAT EPITOI (FE-2a). MI PIROSIT: SearchAction kerul a webhelyre
  (a kereses noindex); a morzsamenu sorszama vagy URL-je elcsuszik; a nem
  kosarba teheto termek InStock-ot allit; a hasznalt termek ujkent megy ki; egy
  `</script>` a nevben lezarja a blokkot; kitalalt mezo (gtin, mpn) kerul a
  termekre.
*/
describe("szervezet és webhely", () => {
  it("a webhelyen nincs SearchAction, és a szervezetre hivatkozik", () => {
    const w = webhelyLd(ALAP)
    expect(w["@type"]).toBe("WebSite")
    expect(JSON.stringify(w)).not.toContain("SearchAction")
    expect(w.publisher).toEqual({ "@id": szervezetLd(ALAP)["@id"] })
  })
})

describe("markaLd (K22)", () => {
  const ok = {
    nev: "Aquaforest",
    url: "https://shop.example/hu/marka/aquaforest",
  }
  it("Brand elem: a bolt markaoldala az url, a gyarto weboldala a sameAs", () => {
    expect(markaLd({ ...ok, weboldal: "https://aquaforest.eu/en/" })).toEqual({
      "@context": "https://schema.org",
      "@type": "Brand",
      name: "Aquaforest",
      url: ok.url,
      sameAs: ["https://aquaforest.eu/en/"],
    })
  })
  it("weboldal nelkul, nem https cimmel, szokozzel vagy nem cimmel nincs blokk", () => {
    for (const weboldal of [
      null,
      undefined,
      "",
      "  ",
      "http://aquaforest.eu",
      "aquaforest.eu",
      "javascript:alert(1)",
      "https://aqua forest.eu",
      "https://localhost",
    ])
      expect(markaLd({ ...ok, weboldal }), String(weboldal)).toBeNull()
  })
  it("ures nevvel nincs blokk, a nev szokozei egyszeruek", () => {
    expect(
      markaLd({ ...ok, nev: "  ", weboldal: "https://aquaforest.eu" }),
    ).toBeNull()
    expect(
      markaLd({
        ...ok,
        nev: "Fauna  Marin",
        weboldal: "https://www.faunamarin.de/en/",
      })?.name,
    ).toBe("Fauna Marin")
  })
})

describe("morzsamenü", () => {
  it("sorszám 1-től, az URL csak ahol van", () => {
    const m = morzsaLd([
      { nev: "Termékek", url: `${ALAP}/hu/categories/termekek` },
      { nev: "Hanna" },
    ])!
    expect(m.itemListElement).toEqual([
      {
        "@type": "ListItem",
        position: 1,
        name: "Termékek",
        item: `${ALAP}/hu/categories/termekek`,
      },
      { "@type": "ListItem", position: 2, name: "Hanna" },
    ])
  })

  it("a nevek dupla szóközét egyre vonja össze, mint a lap morzsamenüje", () => {
    const m = morzsaLd([
      { nev: "Élő  állat", url: `${ALAP}/hu/categories/elo-allat` },
      { nev: "Tubastrea  faulkneri " },
    ])!
    expect(
      (m.itemListElement as { name: string }[]).map((e) => e.name),
    ).toEqual(["Élő állat", "Tubastrea faulkneri"])
  })

  it("üres lánc: nincs blokk", () => {
    expect(morzsaLd([])).toBeNull()
  })
})

describe("elérhetőség és állapot", () => {
  it("csak a kosárba tehető termék InStock, utánrendelésre BackOrder", () => {
    expect(elerhetosegSchema("KAPHATO", false)).toBe(
      "https://schema.org/InStock",
    )
    expect(elerhetosegSchema("KAPHATO", true)).toBe(
      "https://schema.org/BackOrder",
    )
    expect(elerhetosegSchema("ELFOGYOTT", false)).toBe(
      "https://schema.org/OutOfStock",
    )
    expect(elerhetosegSchema("ELADVA", true)).toBe(
      "https://schema.org/OutOfStock",
    )
  })

  it("a használt ágban álló termék használt", () => {
    expect(hasznaltE(["Termékek", "Használt termékek OUTLET áron!"])).toBe(true)
    expect(hasznaltE(["Termékek", "Hanna fotométerek"])).toBe(false)
  })
})

describe("a termék", () => {
  const bemenet: TermekLdBemenet = {
    nev: "Hanna HI780-25",
    url: `${ALAP}/hu/termek/hanna`,
    cikkszam: "HI780-25",
    marka: "Hanna",
    kepek: [`${ALAP}/static/k.webp`],
    ar: 10500,
    penznem: "HUF",
    elerhetoseg: "KAPHATO",
    utanrendeles: false,
    kategoriaNevek: ["Termékek"],
  }

  it("a név dupla szóközét egyre vonja össze, mint a lap h1-e", () => {
    const t = termekLd({ ...bemenet, nev: "Tubastrea  faulkneri " })
    expect(t.name).toBe("Tubastrea faulkneri")
  })

  it("az ajánlat a lap értékeit viszi, kitalált mező nélkül", () => {
    const t = termekLd(bemenet)
    expect(t).toMatchObject({
      "@type": "Product",
      name: "Hanna HI780-25",
      sku: "HI780-25",
      brand: { "@type": "Brand", name: "Hanna" },
      offers: {
        "@type": "Offer",
        price: 10500,
        priceCurrency: "HUF",
        availability: "https://schema.org/InStock",
        itemCondition: "https://schema.org/NewCondition",
      },
    })
    for (const tilos of [
      "gtin",
      "gtin13",
      "mpn",
      "hasVariant",
      "shippingDetails",
    ])
      expect(JSON.stringify(t)).not.toContain(`"${tilos}"`)
  })

  /*
    S5 (commerce-audit-p1). MI PIROSÍTJA: ha a leírás nem kerülne a Product
    blokkba; ha leírás nélkül egy üres vagy kitalált `description` állna ott.
  */
  it("a termék saját leírása `description`, leírás nélkül a mező kimarad", () => {
    expect(
      termekLd({ ...bemenet, leiras: "Pontos pH reagens." }),
    ).toMatchObject({ description: "Pontos pH reagens." })
    expect(termekLd({ ...bemenet, leiras: null })).not.toHaveProperty(
      "description",
    )
    expect(termekLd(bemenet)).not.toHaveProperty("description")
  })

  it("cikkszám és márka nélkül a mező kimarad, nem üres", () => {
    const t = termekLd({ ...bemenet, cikkszam: null, marka: null })
    expect(t).not.toHaveProperty("sku")
    expect(t).not.toHaveProperty("brand")
  })
})

describe("a script tartalma", () => {
  it("egy </script> a névben nem zárja le a blokkot", () => {
    const szoveg = jsonLdSzoveg({ name: "a</script><b>" })
    expect(szoveg).not.toContain("</script>")
    expect(JSON.parse(szoveg)).toEqual({ name: "a</script><b>" })
  })
})

/*
  A GTIN ES A VALTOZATOS CSOPORT (FE-2b). MI PIROSIT: egy rossz ellenorzo-
  jegyu vagy rossz hosszu kod GTIN-nek szamit; az `ean` mogul a `upc` elore
  kerul; egy ismeretlen opcio kitalalt tulajdonsagot kap; a csoport sajat
  ajanlatot allit.
*/
describe("GTIN", () => {
  it("érvényes: 8, 12, 13 és 14 jegy helyes ellenőrző jeggyel", () => {
    for (const kod of [
      "96385074",
      "852464008968",
      "5060139356268",
      "4006381333931",
      "15060139356265",
    ])
      expect(ervenyesGtin(kod), kod).toBe(true)
  })

  it("érvénytelen: rossz ellenőrző jegy, rossz hossz, nem szám", () => {
    for (const kod of [
      "5060139356269",
      "506013935626",
      "1234567",
      "50601393562680",
      "50601393562a8",
      "",
    ])
      expect(ervenyesGtin(kod), kod).toBe(false)
  })

  it("a változat GTIN-je: ean, utána upc, az első érvényes; a barcode NEM forrás", () => {
    expect(valtozatGtin({ ean: "5060139356268", upc: "852464008968" })).toBe(
      "5060139356268",
    )
    expect(valtozatGtin({ ean: "5060139356269", upc: "852464008968" })).toBe(
      "852464008968",
    )
    expect(valtozatGtin({ ean: " 5060139356268 " })).toBe("5060139356268")
    // egy regi importbol jott bolti belso kod: formailag ervenyes, megsem GTIN-forras
    expect(ervenyesGtin("2000000000008")).toBe(true)
    expect(
      valtozatGtin({ barcode: "2000000000008" } as { ean?: null }),
    ).toBeNull()
    expect(valtozatGtin({ ean: null, upc: "" })).toBeNull()
  })
})

describe("termekCsoportLd", () => {
  it("a csoport a termék leírását viszi, a változatok nem ismétlik", () => {
    const csoport = termekCsoportLd({
      nev: "Só",
      url: "https://bolt.test/hu/termek/so",
      csoportAzonosito: "prod_so",
      leiras: "Tengeri só akváriumhoz.",
      kepek: [],
      penznem: "HUF",
      kategoriaNevek: ["Termékek"],
      valtozatok: [
        {
          url: "https://bolt.test/hu/termek/so?v_id=v",
          opciok: [{ nev: "Méret", ertek: "5 kg" }],
          cikkszam: "SO",
          gtin: null,
          kepek: [],
          ar: 1990,
          elerhetoseg: "KAPHATO" as const,
          utanrendeles: false,
        },
      ],
    })
    expect(csoport).toMatchObject({ description: "Tengeri só akváriumhoz." })
    const valtozatok = (csoport as { hasVariant: object[] }).hasVariant
    expect(valtozatok[0]).not.toHaveProperty("description")
  })

  const valtozat = (opciok: { nev: string; ertek: string }[], ar = 1990) => ({
    url: "https://bolt.test/hu/termek/so?v_id=v",
    opciok,
    cikkszam: "SO",
    gtin: null,
    kepek: [],
    ar,
    elerhetoseg: "KAPHATO" as const,
    utanrendeles: false,
  })
  const alap = {
    nev: "Só",
    url: "https://bolt.test/hu/termek/so",
    csoportAzonosito: "prod_so",
    kepek: ["https://bolt.test/k.webp"],
    penznem: "HUF",
    kategoriaNevek: ["Termékek"],
  }

  it("a csoport és a változat neve is egy szóközzel írja a dupla szóközt", () => {
    const ld = termekCsoportLd({
      ...alap,
      nev: "Só  extra",
      valtozatok: [valtozat([{ nev: "Kiszerelés", ertek: "1 kg" }])],
    })
    expect(ld.name).toBe("Só extra")
    const v = (ld.hasVariant as Record<string, unknown>[])[0]!
    expect(v.name).toBe("Só extra (1 kg)")
  })

  it("ismeretlen opció: nincs variesBy és nincs kitalált tulajdonság, a név viszi az értéket", () => {
    const ld = termekCsoportLd({
      ...alap,
      valtozatok: [valtozat([{ nev: "Kiszerelés", ertek: "1 kg" }])],
    })
    expect(ld.variesBy).toBeUndefined()
    expect(ld.offers).toBeUndefined()
    const v = (ld.hasVariant as Record<string, unknown>[])[0]!
    expect(v.name).toBe("Só (1 kg)")
    expect(Object.keys(v)).not.toContain("size")
    // a valtozatnak nincs sajat kepe: a termeke all rajta
    expect(v.image).toEqual(["https://bolt.test/k.webp"])
  })

  it("szín és méret: mindkettő a variesBy-ban, a változaton a saját értékével", () => {
    const ld = termekCsoportLd({
      ...alap,
      valtozatok: [
        valtozat([
          { nev: "Szín", ertek: "Kék" },
          { nev: "Méret", ertek: "M" },
        ]),
      ],
    })
    expect(ld.variesBy).toEqual([
      "https://schema.org/color",
      "https://schema.org/size",
    ])
    const v = (ld.hasVariant as Record<string, unknown>[])[0]!
    expect([v.color, v.size]).toEqual(["Kék", "M"])
  })

  it("opcioTulajdonsag kis- és nagybetű, ékezet nélkül is", () => {
    expect(opcioTulajdonsag("MÉRET")).toBe("size")
    expect(opcioTulajdonsag("meret")).toBe("size")
    expect(opcioTulajdonsag("Kiszerelés")).toBeNull()
  })
})

/*
  AZ ELO ALLAT (t12). MI PIROSIT: a keszleten levo elo allat InStock-ot vagy
  BackOrder-t allit, holott a bolt csak az uzletben adja at; egy elfogyott elo
  allat kaphatonak latszik; a csoport valtozatai elvesztik a jelet.
*/
describe("élő állat: InStoreOnly (t12)", () => {
  it("T12-SEMA: kapható élő állat InStoreOnly, utánrendelésnél is; elfogyottan OutOfStock", () => {
    expect(elerhetosegSchema("KAPHATO", false, true)).toBe(
      "https://schema.org/InStoreOnly",
    )
    expect(elerhetosegSchema("KAPHATO", true, true)).toBe(
      "https://schema.org/InStoreOnly",
    )
    expect(elerhetosegSchema("ELFOGYOTT", false, true)).toBe(
      "https://schema.org/OutOfStock",
    )
    expect(elerhetosegSchema("KAPHATO", false)).toBe(
      "https://schema.org/InStock",
    )
  })

  it("T12-LD: a termék és a csoport minden változata viszi a jelet", () => {
    const t = termekLd({
      nev: "Acropora millepora",
      url: "https://x/hu/termek/acropora-millepora",
      kepek: [],
      ar: 9900,
      penznem: "HUF",
      elerhetoseg: "KAPHATO",
      utanrendeles: false,
      kategoriaNevek: ["Korallok"],
      csakBoltban: true,
    })
    expect((t.offers as { availability: string }).availability).toBe(
      "https://schema.org/InStoreOnly",
    )
    const cs = termekCsoportLd({
      nev: "Acropora",
      url: "https://x/hu/termek/acropora",
      csoportAzonosito: "prod_1",
      kepek: [],
      penznem: "HUF",
      kategoriaNevek: ["Korallok"],
      csakBoltban: true,
      valtozatok: ["S", "M"].map((meret) => ({
        url: `https://x/hu/termek/acropora?v_id=${meret}`,
        opciok: [{ nev: "Méret", ertek: meret }],
        kepek: [],
        ar: 9900,
        elerhetoseg: "KAPHATO" as const,
        utanrendeles: false,
      })),
    })
    for (const v of cs.hasVariant as { offers: { availability: string } }[])
      expect(v.offers.availability).toBe("https://schema.org/InStoreOnly")
  })
})

/*
  A VISSZAKULDESI SZABALY (t12b). MI PIROSIT: a Merchant Centerben beallitott
  szabalytol eltero ertek (napszam, orszag, mod, visszaveteli dij); egy nem
  eldontott mezo (`returnFees`) megjelenik; az elo allat szabalyt kap, mielott
  Balazs dont; a csoport valtozatai elvesztik.
*/
describe("visszaküldési szabály (t12b)", () => {
  const lap = {
    nev: "Hanna HI780",
    url: "https://x/hu/termek/hanna",
    kepek: [],
    ar: 10500,
    penznem: "HUF",
    elerhetoseg: "KAPHATO" as const,
    utanrendeles: false,
    kategoriaNevek: ["Termékek"],
  }
  const ajanlat = (t: Record<string, unknown>) =>
    t.offers as Record<string, unknown>

  it("T12B-SZABALY: a Merchant Center szabálya, betűre, visszaszállítási díj nélkül", () => {
    expect(ajanlat(termekLd(lap)).hasMerchantReturnPolicy).toEqual({
      "@type": "MerchantReturnPolicy",
      applicableCountry: "HU",
      returnPolicyCategory:
        "https://schema.org/MerchantReturnFiniteReturnWindow",
      merchantReturnDays: 14,
      restockingFee: { "@type": "MonetaryAmount", value: 0, currency: "HUF" },
      returnMethod: [
        "https://schema.org/ReturnInStore",
        "https://schema.org/ReturnByMail",
      ],
    })
    expect(JSON.stringify(termekLd(lap))).not.toContain("returnFees")
  })

  it("T12B-ELO-ALLAT: élő állatnál NEM visszaküldhető szabály (acrobot 74973), egy terméknél és a csoportban is", () => {
    const NEM = {
      "@type": "MerchantReturnPolicy",
      applicableCountry: "HU",
      returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
    }
    expect(
      ajanlat(termekLd({ ...lap, csakBoltban: true })).hasMerchantReturnPolicy,
    ).toEqual(NEM)
    const csoport = (csakBoltban: boolean) =>
      termekCsoportLd({
        nev: "X",
        url: "https://x/hu/termek/x",
        csoportAzonosito: "prod_1",
        kepek: [],
        penznem: "HUF",
        kategoriaNevek: [],
        csakBoltban,
        valtozatok: ["S", "M"].map((m) => ({
          url: `https://x/hu/termek/x?v_id=${m}`,
          opciok: [{ nev: "Méret", ertek: m }],
          kepek: [],
          ar: 100,
          elerhetoseg: "KAPHATO" as const,
          utanrendeles: false,
        })),
      }).hasVariant as { offers: Record<string, unknown> }[]
    for (const v of csoport(true))
      expect(v.offers.hasMerchantReturnPolicy).toEqual(NEM)
    for (const v of csoport(false))
      expect(
        (v.offers.hasMerchantReturnPolicy as Record<string, unknown>)
          .returnPolicyCategory,
      ).toBe("https://schema.org/MerchantReturnFiniteReturnWindow")
  })
})

/*
  A SZALLITAS (S11, nautilus audit, acrobot 74973). MI PIROSIT: a termek sajat soraibol kitalalt vagy mas szam kerul a dijba; az ingyenes hatart eleroto ar
  nem 0 dijat kap (vagy az alatta levo is); a zart MPL csomagautomata (nincs kiirt ideje) sort kap; az elo allat (csak boltban) szallitast kap; a tobbvaltozatos
  termek valtozatai a SAJAT arukkal szamolnak; a szallitasi ido eltér a penztar szoveget (1–2 munkanap); a szallitas nelkuli (hibas) lekeres is
  shippingDetails-t ir.
*/
describe("szállítás (S11)", () => {
  const lap = {
    nev: "Hanna HI780",
    url: "https://x/hu/termek/hanna",
    kepek: [],
    ar: 10500,
    penznem: "HUF",
    elerhetoseg: "KAPHATO" as const,
    utanrendeles: false,
    kategoriaNevek: ["Termékek"],
  }
  const sorok = [
    { szerep: "GLS_NORMAL", dijHuf: 3500, ingyenTolHuf: 50000 },
    { szerep: "FOXPOST", dijHuf: 1150, ingyenTolHuf: 30000 },
    { szerep: "MPL_LOCKER", dijHuf: 2000, ingyenTolHuf: null },
  ]
  const reszletek = (t: Record<string, unknown>) =>
    (t.offers as { shippingDetails?: Record<string, unknown>[] })
      .shippingDetails

  it("szolgáltatónként egy sor, a pénztár díjával; a zárt MPL automata (nincs kiírt idő) kimarad", () => {
    const r = reszletek(termekLd({ ...lap, szallitas: sorok }))!
    expect(r).toHaveLength(2)
    expect(r.map((x) => (x.shippingRate as { value: number }).value)).toEqual([
      3500, 1150,
    ])
    expect(r[0]).toEqual({
      "@type": "OfferShippingDetails",
      shippingRate: { "@type": "MonetaryAmount", value: 3500, currency: "HUF" },
      shippingDestination: { "@type": "DefinedRegion", addressCountry: "HU" },
      deliveryTime: {
        "@type": "ShippingDeliveryTime",
        transitTime: {
          "@type": "QuantitativeValue",
          minValue: 1,
          maxValue: 2,
          unitCode: "DAY",
        },
      },
    })
  })

  it("az ingyenes határt elérő ár díja 0, az alatta levőé nem (egy termékes kosár)", () => {
    const dij = (ar: number) =>
      reszletek(termekLd({ ...lap, ar, szallitas: sorok }))!.map(
        (x) => (x.shippingRate as { value: number }).value,
      )
    expect(dij(49999)).toEqual([3500, 0])
    expect(dij(50000)).toEqual([0, 0])
    expect(dij(30000)).toEqual([3500, 0])
    expect(dij(29999)).toEqual([3500, 1150])
  })

  it("élő állatnak (csak boltban), szállítási sor nélkül és üres listával nincs shippingDetails", () => {
    expect(
      reszletek(termekLd({ ...lap, csakBoltban: true, szallitas: sorok })),
    ).toBeUndefined()
    expect(reszletek(termekLd(lap))).toBeUndefined()
    expect(reszletek(termekLd({ ...lap, szallitas: [] }))).toBeUndefined()
    expect(reszletek(termekLd({ ...lap, szallitas: null }))).toBeUndefined()
  })

  // 4e4f8c5b. MI PIROSÍT: ha a készlet nélküli, rendelhető termék 1–2 napos szállítási időt állítana a keresőnek.
  it("utánrendelésre nincs shippingDetails, az elérhetőség BackOrder marad", () => {
    const t = termekLd({ ...lap, utanrendeles: true, szallitas: sorok })
    expect(reszletek(t)).toBeUndefined()
    expect((t.offers as { availability: string }).availability).toBe(
      "https://schema.org/BackOrder",
    )
    expect(JSON.stringify(t)).not.toContain("deliveryTime")
  })

  it("a többváltozatos termék változatai a SAJÁT áraikkal számolnak", () => {
    const cs = termekCsoportLd({
      nev: "X",
      url: "https://x/hu/termek/x",
      csoportAzonosito: "prod_1",
      kepek: [],
      penznem: "HUF",
      kategoriaNevek: [],
      szallitas: sorok,
      valtozatok: [10000, 60000].map((ar) => ({
        url: `https://x/hu/termek/x?v_id=${ar}`,
        opciok: [{ nev: "Méret", ertek: String(ar) }],
        kepek: [],
        ar,
        elerhetoseg: "KAPHATO" as const,
        utanrendeles: false,
      })),
    }).hasVariant as {
      offers: { shippingDetails: { shippingRate: { value: number } }[] }
    }[]
    expect(
      cs[0]!.offers.shippingDetails.map((x) => x.shippingRate.value),
    ).toEqual([3500, 1150])
    expect(
      cs[1]!.offers.shippingDetails.map((x) => x.shippingRate.value),
    ).toEqual([0, 0])
  })

  it("a szállítási idő a pénztár kiírt szövegéhez kötött: 1–2 munkanap a Foxpostnál, a GLS-nél (pont és ház), az MPL-nél (ház és Postapont)", () => {
    const szotar = readFileSync(
      join(__dirname, "../i18n/dictionary/hu.ts"),
      "utf8",
    )
    for (const kulcs of [
      "modeFoxpostText",
      "modeGlsPointText",
      "modeGlsHomeText",
      "modeMplHomeText",
      "modeMplPostapontText",
    ])
      expect(szotar).toMatch(new RegExp(`${kulcs}:[^\n]*1–2 munkanap`))
    for (const szerep of [
      "GLS_NORMAL",
      "GLS_HEAVY",
      "FOXPOST",
      "MPL_HOME",
      "MPL_POSTAPONT",
    ])
      expect(SZALLITASI_IDO_NAP[szerep]).toEqual({ min: 1, max: 2 })
    expect(SZALLITASI_IDO_NAP.MPL_LOCKER).toBeUndefined()
  })
})

/**
 * A TUDASTAR CIKK JSON-LD-JE (d99794b8). MI PIROSIT: ha a kiado nem a bolt szervezetere mutat; ha ures mezo `null`-kent vagy
 * `undefined`-kent a blokkba kerul; ha a datumok nem a megadott ertekek; ha a nyelv nem magyar.
 */
describe("cikkLd", () => {
  const alap = {
    cim: "Vízcsere, hogyan csináljam?",
    url: "https://shop.acropora.hu/hu/tudastar/vizcsere",
    alapUrl: "https://shop.acropora.hu",
  }

  it("a teljes adatból Article, a bolt szervezetével mint kiadóval", () => {
    const ld = cikkLd({
      ...alap,
      leiras: "Röviden a vízcseréről.",
      kepUrl: "https://commerce-stage.acropora.hu/static/a.webp",
      megjelent: "2024-05-01T10:00:00.000Z",
      frissitve: "2024-06-01T10:00:00.000Z",
    })
    expect(ld).toEqual({
      "@context": "https://schema.org",
      "@type": "Article",
      headline: alap.cim,
      mainEntityOfPage: alap.url,
      inLanguage: "hu",
      publisher: { "@id": "https://shop.acropora.hu/#szervezet" },
      description: "Röviden a vízcseréről.",
      image: "https://commerce-stage.acropora.hu/static/a.webp",
      datePublished: "2024-05-01T10:00:00.000Z",
      dateModified: "2024-06-01T10:00:00.000Z",
    })
  })

  it("az üres mező kimarad, nem kerül null a blokkba", () => {
    const ld = cikkLd({
      ...alap,
      leiras: null,
      kepUrl: null,
      megjelent: null,
      frissitve: null,
    })
    expect(Object.keys(ld).sort()).toEqual(
      [
        "@context",
        "@type",
        "headline",
        "inLanguage",
        "mainEntityOfPage",
        "publisher",
      ].sort(),
    )
  })
})
