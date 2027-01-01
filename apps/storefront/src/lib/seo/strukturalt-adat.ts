import { STORE_NAME } from "@lib/store"

/**
 * A STRUKTURALT ADAT (JSON-LD) EPITOI (SEO frontend FE-2a, acrobot 27553;
 * roadmap FE-2 sora, Balazs 2026-10-07-i dontesenek 3. pontja).
 *
 * TISZTA FUGGVENYEK: a lap a SAJAT, mar kiszamolt adatat adja be (amit a vevo
 * is lat), es az epito csak formaz. Igy a JSON-LD nem tud mast allitani, mint a
 * lap: ugyanabbol az ertekbol jon. Az FE-8 szerzodes ezt a kiszolgalt HTML-en
 * is ellenorzi (ar, elerhetoseg, morzsamenu).
 *
 * MOST: Organization es WebSite minden lapon (SearchAction NELKUL, mert a
 * kereses noindex); BreadcrumbList a termek- es a kategorialapon; Product az
 * EGYVALTOZATOS termeken; ProductGroup + hasVariant a TOBBVALTOZATOSON
 * (FE-2b); gtin8/12/13/14 a valtozat `ean` vagy `upc` mezojebol, ha
 * ervenyes GTIN all benne (FE-2b, a P0 PR 4 tolti; a `barcode` nem forras).
 *
 * ELO ALLAT (SEO P1-12, t12): a keszleten levo elo allat `InStoreOnly`, mert a
 * bolt csak szemelyesen, az uzletben adja at (a lap ugyanezt irja ki); a gyoker
 * a lap vilaganak szabalya (`ELO_ALLAT_GYOKEREK`).
 *
 * NEM MOST, es ezert nem talalunk ki erteket ra:
 * - mpn: a Medusa valtozaton nincs gyartoi cikkszam mezo, es a P0 PR 4 sem hoz
 *   ilyet.
 *
 * A SZALLITAS (`shippingDetails`, nautilus audit S11, acrobot 74973, 2026-12-16): a termeklap SAJAT szallitasi soraibol (`productShipping`: a penztar
 * ugyanazon fuggvenyei, szolgaltatonkent dij es ingyenes hatar), semmi nem kitalalt. Egy sor egy `OfferShippingDetails`: egy dij, HU cel,
 * a szallitasi ido a penztarban kiirt "1–2 munkanap" (GLS, GLS nehez, Foxpost, MPL haz es Postapont; a zart csomagautomata nem kap sort: a Google
 * a `deliveryTime`-ot kéri, es nem talalunk ki). A DIJ EGY EGYETLEN TERMEKBOL ALLO KOSARRA SZOL: ha a termek ara eleri az ingyenes hatart, a dij 0.
 * A bolt tobbtetelű kosarra mas ingyenes-hatart szamit, azt a strukturalt adat nem tudja (a `shippingConditions` nem resze a Google merchant-listing
 * leirasanak). ELO ALLATRA nincs szallitas (csak az uzletben adjuk at), tehat nincs sor sem. UTANRENDELESRE (nincs keszlet, de rendelheto) sincs sor:
 * a bolt ilyenkor a beerkezes utan jelentkezik, a kiirt napszam erre nem igaz (a penztar sem irja, 4941322a).
 *
 * ELO ALLATRA A VISSZAKULDESI SZABALY `MerchantReturnNotPermitted` (acrobot 74973: jogi szoveg nelkul ez a legovatosabb alak; a korabbi "nincs szabaly"
 * dontes, t12b, ezzel lezarult): elo allatra nincs elallas szerinti visszakuldes. A Google ehhez csak az `applicableCountry`-t kéri.
 */

/**
 * A VISSZAKULDESI SZABALY (SEO P1-12, t12b), a nem elo allat ajanlatain.
 *
 * FORRAS: a Merchant Centerben 2026-10-05-en beallitott szabaly (acrobot
 * emleke, id 2089, Google szal): Magyarorszag, 14 nap, nincs visszaveteli dij,
 * 14 napos visszautalas, visszakuldes uzletben, postan vagy Foxposttal. A
 * Google ezt mar ismeri a boltrol, tehat a lap ugyanezt mondja.
 *
 * KIMARAD, MERT NINCS ELDONTVE (acrobot 29063): a `returnFees`. A Merchant
 * Center "nincs dij"-a a VISSZAVETELI dijra (restocking fee) szol, nem arra, hogy
 * a visszakuldes szallitasat ki fizeti; az Balazs dontese. A 14 napos
 * visszautalasnak nincs schema.org mezoje, ezert az sem all itt.
 */
export const VISSZAKULDESI_SZABALY: JsonLd = {
  "@type": "MerchantReturnPolicy",
  applicableCountry: "HU",
  returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
  merchantReturnDays: 14,
  restockingFee: { "@type": "MonetaryAmount", value: 0, currency: "HUF" },
  returnMethod: [
    "https://schema.org/ReturnInStore",
    "https://schema.org/ReturnByMail",
  ],
}

export type JsonLd = Record<string, unknown>

/** A termek szallitasi sora, ahogy a penztar adja (`productShipping`): szerep, dij, ingyenes hatar. */
export type SzallitasSor = {
  szerep: string
  dijHuf: number
  ingyenTolHuf: number | null
}

/**
 * A penztarban kiirt szallitasi ido szerepenkent (a "1–2 munkanap" a `checkoutShipping.mode*Text` szotar-szovegekbol: Foxpost, GLS pont, GLS haz,
 * MPL haz es Postapont). Az MPL csomagautomatanak nincs kiirt ideje (zarva van): nincs bejegyzes, tehat nincs sor (nem talalunk ki idot). A spec a
 * szotar szovegehez kotve ellenorzi.
 */
export const SZALLITASI_IDO_NAP: Record<string, { min: number; max: number }> =
  {
    GLS_NORMAL: { min: 1, max: 2 },
    GLS_HEAVY: { min: 1, max: 2 },
    FOXPOST: { min: 1, max: 2 },
    MPL_HOME: { min: 1, max: 2 },
    MPL_POSTAPONT: { min: 1, max: 2 },
  }

/**
 * Az `OfferShippingDetails` sorok: szolgaltatonkent egy (a Google szerint "csak egy shippingRate" tartozhat egy sorhoz, tobb dijhoz tobb sor kell).
 * Ures lista, ha nincs olyan sor, amihez idot tudunk mondani.
 */
export function szallitasLd(
  sorok: readonly SzallitasSor[],
  ar: number,
  penznem: string,
): JsonLd[] {
  return sorok.flatMap((sor) => {
    const ido = SZALLITASI_IDO_NAP[sor.szerep]
    if (!ido) return []
    const dij =
      sor.ingyenTolHuf !== null && ar >= sor.ingyenTolHuf ? 0 : sor.dijHuf
    return [
      {
        "@type": "OfferShippingDetails",
        shippingRate: {
          "@type": "MonetaryAmount",
          value: dij,
          currency: penznem,
        },
        shippingDestination: { "@type": "DefinedRegion", addressCountry: "HU" },
        deliveryTime: {
          "@type": "ShippingDeliveryTime",
          transitTime: {
            "@type": "QuantitativeValue",
            minValue: ido.min,
            maxValue: ido.max,
            unitCode: "DAY",
          },
        },
      },
    ]
  })
}

/** A bolt maga. Logo nincs a kirakatban, ezert nem allitunk logot. */
export function szervezetLd(alapUrl: string): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${alapUrl}/#szervezet`,
    name: STORE_NAME,
    url: alapUrl,
  }
}

/**
 * A webhely. SearchAction SZANDEKOSAN NINCS: a keresesi talalati lap noindex
 * (Balazs dontese, 4. pont), es egy SearchAction pont oda kuldene a keresot.
 */
export function webhelyLd(alapUrl: string): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${alapUrl}/#webhely`,
    name: STORE_NAME,
    url: alapUrl,
    inLanguage: "hu-HU",
    publisher: { "@id": `${alapUrl}/#szervezet` },
  }
}

/**
 * A MARKA MINT MARKA (K22, 2026-12-21; acrobot 77119): a markaoldal strukturalt adataban egy `Brand` elem, `url`-je a bolt sajat markaoldala, `sameAs`-a a
 * gyarto weboldala (a marka rekord `website_url` mezoje, ami a kirakaton emberi linkkent SZANDEKOSAN nem jelenik meg: a markaoldal dolga a mi termekeinkhez
 * vinni a vevot, nem a gyartohoz). A weboldal egyetlen tiszta https cim kell legyen; mas (ures, nem https, szokozos, nem cim) eseten NINCS blokk, mert egy
 * `sameAs` nelkuli `Brand` csak a markaoldal nevet ismetelne. A nev a megjelenitett nev (ugyanaz, mint a h1).
 */
export function markaLd(b: {
  nev: string
  url: string
  weboldal?: string | null
}): JsonLd | null {
  const nev = tisztaNev(b.nev ?? "")
  const weboldal = (b.weboldal ?? "").trim()
  if (!nev || !weboldal || /\s/.test(weboldal)) return null
  let cim: URL
  try {
    cim = new URL(weboldal)
  } catch {
    return null
  }
  if (cim.protocol !== "https:" || !cim.hostname.includes(".")) return null
  return {
    "@context": "https://schema.org",
    "@type": "Brand",
    name: nev,
    url: b.url,
    sameAs: [cim.href],
  }
}

/**
 * A TERMEKNEV EGYSZERUSITETT SZOKOZZEL (teszt kirakat QA, kartya f1e2f861, 8. pont): a katalogus neve dupla szokozt
 * hordozhat ("Tubastrea  faulkneri"), a h1 HTML-ben osszevonodik, a strukturalt adat viszont megtartotta, es a ketto
 * eltert. A nev ugyanaz marad, csak a szokoz-sorozat egy szokoz.
 */
const tisztaNev = (nev: string): string => nev.replace(/\s+/g, " ").trim()

export type MorzsaElem = { nev: string; url?: string }

/**
 * A MORZSAMENU: ugyanazok az elemek, ugyanabban a sorrendben, mint a lapon
 * latszo `nav[aria-label="Morzsamenü"]`. Az utolso elem a lap maga; annak
 * nem kotelezo URL (a schema.org szerint az aktualis lap).
 */
export function morzsaLd(elemek: MorzsaElem[]): JsonLd | null {
  if (!elemek.length) return null
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: elemek.map((elem, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: tisztaNev(elem.nev),
      ...(elem.url ? { item: elem.url } : {}),
    })),
  }
}

/**
 * A lapon latszo elerhetoseg (`availabilityOf`) schema.org alakja.
 * `KAPHATO`: a gomb kosarba tesz. Ha csak utanrendelesre (nincs keszlet, de a
 * valtozat engedi), az `BackOrder`, kulonben `InStock`.
 * `ELFOGYOTT`, `ELADVA`: a gomb nem tesz kosarba, tehat `OutOfStock`.
 */
export type LatottElerhetoseg = "KAPHATO" | "ELFOGYOTT" | "ELADVA"

export function elerhetosegSchema(
  elerhetoseg: LatottElerhetoseg,
  utanrendeles: boolean,
  /** elo allat: csak az uzletben adjuk at (t12) */
  csakBoltban = false,
): string {
  if (elerhetoseg !== "KAPHATO") return "https://schema.org/OutOfStock"
  if (csakBoltban) return "https://schema.org/InStoreOnly"
  return utanrendeles
    ? "https://schema.org/BackOrder"
    : "https://schema.org/InStock"
}

/** Hasznalt-e a termek: a besorolasa (a morzsamenu lanca) a hasznalt agban all. */
export function hasznaltE(kategoriaNevek: string[]): boolean {
  return kategoriaNevek.some((nev) => /haszn[aá]lt/i.test(nev))
}

export type TermekLdBemenet = {
  /** a termek neve: a lap H1-e */
  nev: string
  /** a lap kanonikus cime */
  url: string
  /** a cikkszam (a valtozat `sku`-ja), ha van */
  cikkszam?: string | null
  /** a marka (a Medusa gyujtemenye), ha van */
  marka?: string | null
  /** abszolut kepcimek, a fo kep elol */
  kepek: string[]
  /** a lapon latszo ar (`product-price` `data-value`), egesz forintban */
  ar: number
  /** ISO 4217, nagybetuvel (`HUF`) */
  penznem: string
  /** a lapon latszo elerhetoseg */
  elerhetoseg: LatottElerhetoseg
  /** nincs keszlet, de a valtozat utanrendelheto */
  utanrendeles: boolean
  /** a besorolas kategorianevei (a morzsamenu lanca), a hasznalt allapothoz */
  kategoriaNevek: string[]
  /** a valtozat ervenyes GTIN-je (`valtozatGtin`), ha van */
  gtin?: string | null
  /** a termek sajat, sima szoveges leirasa (`termekSajatLeiras`), ha van */
  leiras?: string | null
  /** elo allat: csak az uzletben adjuk at (`InStoreOnly`) */
  csakBoltban?: boolean
  /** a termek szallitasi sorai (`productShipping`), ha megvannak; nelkuluk nincs `shippingDetails` */
  szallitas?: readonly SzallitasSor[] | null
}

/** Az elo allat visszakuldesi szabalya: nincs elallas szerinti visszakuldes (lasd a fajl fejleceben). */
export const ELO_ALLAT_VISSZAKULDESI_SZABALY: JsonLd = {
  "@type": "MerchantReturnPolicy",
  applicableCountry: "HU",
  returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
}

/** Egy ajanlat: a lapon latszo ar es elerhetoseg. */
function ajanlatLd(b: {
  url: string
  ar: number
  penznem: string
  elerhetoseg: LatottElerhetoseg
  utanrendeles: boolean
  kategoriaNevek: string[]
  csakBoltban?: boolean
  szallitas?: readonly SzallitasSor[] | null
}): JsonLd {
  // utanrendelesre (nincs keszlet) a "1–2 munkanap" nem igaz: a sor szallitasi ido nelkul nem megy, tehat egy sem (4e4f8c5b)
  const szallitasSorok =
    !b.csakBoltban && !b.utanrendeles && b.szallitas?.length
      ? szallitasLd(b.szallitas, b.ar, b.penznem)
      : []
  return {
    "@type": "Offer",
    url: b.url,
    price: b.ar,
    priceCurrency: b.penznem,
    availability: elerhetosegSchema(
      b.elerhetoseg,
      b.utanrendeles,
      b.csakBoltban,
    ),
    itemCondition: hasznaltE(b.kategoriaNevek)
      ? "https://schema.org/UsedCondition"
      : "https://schema.org/NewCondition",
    seller: { "@type": "Organization", name: STORE_NAME },
    hasMerchantReturnPolicy: b.csakBoltban
      ? ELO_ALLAT_VISSZAKULDESI_SZABALY
      : VISSZAKULDESI_SZABALY,
    ...(szallitasSorok.length ? { shippingDetails: szallitasSorok } : {}),
  }
}

/**
 * A TERMEK, EGY AJANLATTAL. Csak egyvaltozatos termekre: a hivo ellenorzi
 * (`egyValtozatos`). Tobbvaltozatosnal a Product blokk inkabb elmarad, mint
 * hogy egy valtozat arat az egesz termekre allitsa (acrobot 27553).
 */
export function termekLd(b: TermekLdBemenet): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: tisztaNev(b.nev),
    url: b.url,
    ...(b.leiras ? { description: b.leiras } : {}),
    ...(b.kepek.length ? { image: b.kepek } : {}),
    ...(b.cikkszam ? { sku: b.cikkszam } : {}),
    ...gtinMezo(b.gtin),
    ...(b.marka ? { brand: { "@type": "Brand", name: b.marka } } : {}),
    offers: ajanlatLd(b),
  }
}

/**
 * AZ OPCIO NEVE A SCHEMA.ORG TULAJDONSAGRA (`variesBy`). Csak az ismert nevek:
 * egy ismeretlen opcio (pl. "Kiszereles") nem kap kitalalt tulajdonsagot, a
 * valtozat neve viszont az erteket igy is hordozza.
 */
const OPCIO_TULAJDONSAG: Record<string, string> = {
  meret: "size",
  méret: "size",
  size: "size",
  szin: "color",
  szín: "color",
  color: "color",
  anyag: "material",
  material: "material",
  minta: "pattern",
  pattern: "pattern",
}

export function opcioTulajdonsag(opcioNev: string): string | null {
  return (
    OPCIO_TULAJDONSAG[opcioNev.trim().toLowerCase().normalize("NFC")] ?? null
  )
}

export type ValtozatLdBemenet = {
  /** a valtozat sajat cime: a termeklap `?v_id=`-vel */
  url: string
  /** az opciok, a lap opcio-gombjainak ertekevel */
  opciok: { nev: string; ertek: string }[]
  cikkszam?: string | null
  gtin?: string | null
  /** a valtozat kepei, ha vannak; kulonben a termeke */
  kepek: string[]
  /** a valtozat ara, ahogy a lap a kivalasztasa utan mutatja */
  ar: number
  elerhetoseg: LatottElerhetoseg
  utanrendeles: boolean
}

export type TermekCsoportLdBemenet = {
  nev: string
  url: string
  /** a csoport allando azonositoja (a termek Medusa-azonositoja) */
  csoportAzonosito: string
  marka?: string | null
  /** a termek sajat, sima szoveges leirasa (`termekSajatLeiras`), ha van */
  leiras?: string | null
  kepek: string[]
  penznem: string
  kategoriaNevek: string[]
  valtozatok: ValtozatLdBemenet[]
  /** elo allat: csak az uzletben adjuk at (`InStoreOnly`) */
  csakBoltban?: boolean
  /** a termek szallitasi sorai (`productShipping`), ha megvannak */
  szallitas?: readonly SzallitasSor[] | null
}

/**
 * A TOBBVALTOZATOS TERMEK (FE-2b): ProductGroup, a valtozatok `hasVariant`
 * alatt, mindegyik a SAJAT araval, keszletevel, cikkszamaval es GTIN-jevel,
 * ugyanugy, ahogy a lap a valtozat kivalasztasa utan mutatja. A csoportnak
 * nincs sajat ajanlata: egy valtozat arat az egesz termekre allitana.
 *
 * A `variesBy` csak az ismert opciokat sorolja (`opcioTulajdonsag`); ha egy sem
 * ismert, a mezo kimarad.
 */
export function termekCsoportLd(b: TermekCsoportLdBemenet): JsonLd {
  const opcioNevek = Array.from(
    new Set(b.valtozatok.flatMap((v) => v.opciok.map((o) => o.nev))),
  )
  const valtozik = opcioNevek
    .map(opcioTulajdonsag)
    .filter((t): t is string => t !== null)
  return {
    "@context": "https://schema.org",
    "@type": "ProductGroup",
    name: tisztaNev(b.nev),
    url: b.url,
    productGroupID: b.csoportAzonosito,
    ...(b.leiras ? { description: b.leiras } : {}),
    ...(b.kepek.length ? { image: b.kepek } : {}),
    ...(b.marka ? { brand: { "@type": "Brand", name: b.marka } } : {}),
    ...(valtozik.length
      ? {
          variesBy: Array.from(new Set(valtozik)).map(
            (t) => `https://schema.org/${t}`,
          ),
        }
      : {}),
    hasVariant: b.valtozatok.map((v) => {
      const ertekek = v.opciok.map((o) => o.ertek).filter(Boolean)
      const tulajdonsagok = Object.fromEntries(
        v.opciok.flatMap((o) => {
          const t = opcioTulajdonsag(o.nev)
          return t && o.ertek ? [[t, o.ertek]] : []
        }),
      )
      const kepek = v.kepek.length ? v.kepek : b.kepek
      return {
        "@type": "Product",
        name: ertekek.length
          ? `${tisztaNev(b.nev)} (${ertekek.join(", ")})`
          : tisztaNev(b.nev),
        url: v.url,
        ...(kepek.length ? { image: kepek } : {}),
        ...(v.cikkszam ? { sku: v.cikkszam } : {}),
        ...gtinMezo(v.gtin),
        ...tulajdonsagok,
        offers: ajanlatLd({
          url: v.url,
          ar: v.ar,
          penznem: b.penznem,
          elerhetoseg: v.elerhetoseg,
          utanrendeles: v.utanrendeles,
          kategoriaNevek: b.kategoriaNevek,
          csakBoltban: b.csakBoltban,
          szallitas: b.szallitas,
        }),
      }
    }),
  }
}

/**
 * ERVENYES GTIN-E (GS1): 8, 12, 13 vagy 14 szamjegy, es stimmel az ellenorzo
 * szamjegy. Egy rossz kod a Merchant Centerben hibat ad, tehat inkabb
 * kimarad, mint hogy hamisat allitsunk.
 */
export function ervenyesGtin(kod: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(kod)) return false
  const jegyek = Array.from(kod, Number)
  const ellenorzo = jegyek.pop()!
  // jobbrol balra: a legutolso adatjegy 3-as sulyu, utana 1, 3, 1, ...
  const osszeg = jegyek
    .reverse()
    .reduce((acc, jegy, i) => acc + jegy * (i % 2 === 0 ? 3 : 1), 0)
  return (10 - (osszeg % 10)) % 10 === ellenorzo
}

/**
 * A VALTOZAT GTIN-JE: az `ean`, utana az `upc` mezo elso ervenyes kodja (a P0
 * PR 4 a 13 jegyut az `ean`-ba, a 12 jegyut az `upc`-be irja). Nincs ervenyes
 * kod: `null`, es a JSON-LD-bol a mezo KIMARAD (nem ures).
 *
 * A `barcode` mezo NEM forras (barracuda atvetele, #531): azt az OS nem irja,
 * egy regi importbol pedig bolti belso kod (2-vel kezdodo, a GS1 szerint bolti
 * hasznalatra szant tartomany) all benne, ami formailag ervenyes 13 jegyu kod,
 * es gtin13-kent kimenne.
 */
export function valtozatGtin(v: {
  ean?: string | null
  upc?: string | null
}): string | null {
  for (const nyers of [v.ean, v.upc]) {
    const kod = nyers?.trim()
    if (kod && ervenyesGtin(kod)) return kod
  }
  return null
}

/** A GTIN a hossza szerinti schema.org mezoben (`gtin13`, `gtin12`, ...). */
function gtinMezo(kod: string | null | undefined): JsonLd {
  return kod ? { [`gtin${kod.length}`]: kod } : {}
}

/**
 * A `<script>` tartalma: a `<` kodolva, hogy egy termeknevben allo `</script>`
 * ne zarhassa le a blokkot (es ne nyithasson HTML-t).
 */
export function jsonLdSzoveg(adat: JsonLd): string {
  return JSON.stringify(adat).replace(/</g, "\\u003c")
}

export type CikkLdBemenet = {
  cim: string
  url: string
  leiras: string | null
  kepUrl: string | null
  megjelent: string | null
  frissitve: string | null
  alapUrl: string
}

/**
 * EGY TUDASTAR CIKK (Article): a lap SAJAT, mar kiszamolt adataibol (cim, canonical, bevezeto, boritokep, datumok). A kiado a bolt
 * szervezete (`#szervezet`, mint a webhelyLd-ben); szerzot nem talalunk ki. Ures mezo kimarad, nem kerul `null` a blokkba.
 */
export function cikkLd(b: CikkLdBemenet): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: b.cim,
    mainEntityOfPage: b.url,
    inLanguage: "hu",
    publisher: { "@id": `${b.alapUrl}/#szervezet` },
    ...(b.leiras ? { description: b.leiras } : {}),
    ...(b.kepUrl ? { image: b.kepUrl } : {}),
    ...(b.megjelent ? { datePublished: b.megjelent } : {}),
    ...(b.frissitve ? { dateModified: b.frissitve } : {}),
  }
}
