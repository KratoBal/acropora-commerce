import type { Key } from "@lib/i18n/dictionary"
import {
  JOGI_DOKUMENTUMOK,
  fogyasztobaratBekapcsolva,
  jogiOldal,
} from "@lib/util/fogyasztobarat"

/**
 * A LABLEC HIVATKOZASAI, EGY HELYEN.
 *
 * A forras a MAI ELO BOLT lableca (shop.acropora.hu), nem a tervfajl. Balazs
 * dontese, es lemerve is ez all: a tervfajl EGYALTALAN NEM TARTALMAZ lablecet
 * (nulla `footer` elofordulas). A cim es az email szerepel benne egyszer, de a
 * "Kerdezd a boltot" doboz tartalmakent, nem lablec-szovegkent.
 *
 * A bolt lableca TIZENHAROM hivatkozast tart, harom oszlopban. Ebbol hatnak van
 * megfeleloje a kirakatban, hetnek NINCS.
 *
 * === MIERT VAN A HET KULSO CIM EGY LISTABAN, ES MIERT NEM A JSX KOZOTT ===
 *
 * acrobot keresе (2026-09-08), es az indoka egy sor: amikor ezek a lapok
 * elkeszulnek, EGY helyen kell atirni oket -- ha het helyen allnanak, hat
 * atirodna, es a hetediket senki nem venne eszre.
 *
 * === ES EGY FELTETEL, AMI NELKUL A HET HIVATKOZAS HAZUDNI FOG ===
 *
 * Ma a shop.acropora.hu A VALODI BOLT: ott vasarolnak, es az ott allo ASZF a
 * ma ervenyes. Egy odavivo link tehat IGAZAT mond.
 *
 * Ez ELESITESKOR fordul at. Amint az uj kirakat lesz a bolt, egy "ASZF" link,
 * ami egy MASIK boltba viszi a vevot, rosszabb a hianyzo linknel.
 *
 *   AZ ELESITES ELOTT MIND A HET TETELNEK SAJAT LAPRA KELL MUTATNIA.
 *
 * A szovegeket NEM lehet gepiesen atmasolni: harom kozuluk jogi szoveg, es az
 * UNAS boltra irt ASZF a UNAS fizetesi es szallitasi folyamatat irja le. Egy
 * masik motoron ugyanaz a szoveg mar nem igaz. Ez kulon, emberi munka.
 */

/**
 * AZ OSZLOP IS ADAT, NEM A JSX TULAJDONA.
 *
 * A bolt lableceben a tizenharom tetel HAROM oszlopban all, es a csoportositas
 * nem kozombos: a "Kosár" a vasarloi fiok mellett all, nem az oldalterkepen.
 * Ha az oszlop a JSX-ben dolne el, a lista ket helyen mondana meg ugyanazt --
 * es a ket hely elteveddese nem hibazna, csak mast mutatna.
 */
export type LablecOszlop = "oldalterkep" | "fiok" | "informaciok"

export const OSZLOP_CIMEK: Record<LablecOszlop, string> = {
  oldalterkep: "Oldaltérkép",
  fiok: "Vásárlói fiók",
  informaciok: "Információk",
}

/** Az oszlopcimek szotar-kulcsai. */
export const OSZLOP_KULCSOK: Record<LablecOszlop, Key> = {
  oldalterkep: "footerText.colSitemap",
  fiok: "footerText.colAccount",
  informaciok: "footerText.colInfo",
}

/** A jogi dokumentumok feliratainak szotar-kulcsai, azonosito (`slug`) szerint; egy uj dokumentum kulcs nelkul a magyar cimet kapja. */
export const JOGI_KULCS: Readonly<Record<string, Key | undefined>> = {
  aszf: "footerText.legalTerms",
  adatkezeles: "footerText.legalPrivacy",
  impresszum: "footerText.legalImprint",
  "elallasi-jog": "footerText.legalWithdrawal",
  "elallasi-nyilatkozat": "footerText.legalWithdrawalForm",
  szavatossag: "footerText.legalWarranty",
  suti: "footerText.legalCookies",
}

/** A megjelenesi sorrend, a bolt lableceenek megfeleloen. */
export const OSZLOP_SORREND: readonly LablecOszlop[] = [
  "oldalterkep",
  "fiok",
  "informaciok",
] as const

export type LablecHivatkozas = {
  cimke: string
  /** A felirat szotar-kulcsa (az angol kirakat ezt fordítja); a jogi dokumentumoknak a `JOGI_KULCS` adja. */
  kulcs?: Key
  cim: string
  oszlop: LablecOszlop
  /**
   * A TARTALMA CSAK MAGYARUL LETEZIK (d99794b8: a regi bolt Rolunk es cegtortenet oldala magyar, a fordítás külön tétel): az angol
   * lablec nem viszi ide a vevot, mert az `/en-hu/rolunk` 404.
   */
  csakMagyar?: true
}

/**
 * AKINEK VAN MEGFELELOJE A KIRAKATBAN. Sajat utvonalra megy.
 *
 * A HAROM FIOK-TETEL UGYANODA MUTAT, ES EZ MERES, NEM HANYAGSAG: a kirakatban
 * egyetlen `/account` utvonal all, parhuzamos agakkal (`@login` es
 * `@dashboard`). Bejelentkezes nelkul a belepteto lap jon, bejelentkezve a
 * fiok -- vagyis mind a harom felirat a HELYES lapra visz, csak a cimuk ma nem
 * tud kulonbozni. Kulon `/account/register` utvonal nem letezik.
 */
export const SAJAT_HIVATKOZASOK: readonly LablecHivatkozas[] = [
  {
    cimke: "Főoldal",
    kulcs: "footerText.home",
    oszlop: "oldalterkep",
    cim: "/",
  },
  {
    cimke: "Termékek",
    kulcs: "footerText.products",
    oszlop: "oldalterkep",
    cim: "/store",
  },
  /*
    UJ TETEL A BOLT LABLECEHEZ KEPEST (Balazs, 2026-10-27, kirakat-lablec-kep):
    a markak listaja, a `/marka` lapon. A regi boltban nincs ilyen.
  */
  {
    cimke: "Forgalmazott márkák",
    kulcs: "footerText.brands",
    oszlop: "oldalterkep",
    cim: "/marka",
  },
  {
    cimke: "Belépés",
    kulcs: "footerText.login",
    oszlop: "fiok",
    cim: "/account",
  },
  {
    cimke: "Regisztráció",
    kulcs: "footerText.register",
    oszlop: "fiok",
    cim: "/account",
  },
  {
    cimke: "Profilom",
    kulcs: "footerText.profile",
    oszlop: "fiok",
    cim: "/account",
  },
  { cimke: "Kosár", kulcs: "footerText.cart", oszlop: "fiok", cim: "/cart" },
  /*
    A VENDEG BEJARATA (2026-11-05, kartya a rendelesem-oldalhoz): a "Rendeles megtekintese" lapra eddig
    SEMMI nem hivatkozott, a vendeg csak a cimet begepelve ernie el. A regi boltban ez a "rendeles
    koveteses" lap volt; itt a sajat lap, nem a regi bolt.
  */
  {
    cimke: "Rendelés megtekintése",
    kulcs: "footerText.orderView",
    oszlop: "fiok",
    cim: "/rendeles-megtekintese",
  },
  /*
    SAJAT OLDALA VAN (commerce-audit-p1, P1/11): az "Elérhetőségek" eddig a regi
    UNAS boltra mutatott, ami a domainvaltas utan onmagara mutatna. A ceg-adatokat
    mutatja (`CEG`, lent), ugyanabbol a forrasbol, mint ez a lablec.
  */
  {
    cimke: "Elérhetőségek",
    kulcs: "footerText.contact",
    oszlop: "informaciok",
    cim: "/elerhetosegek",
  },
  /*
    A REGI BOLT ROLUNK ES CEGTORTENET OLDALA (d99794b8, 2026-12-05, Balazs igene): a teszt kirakat sajat oldalai, a `content-page` modulbol.
    Csak a magyar lablecben (a tartalom magyar). A `PAGE` sorok betoltese elott a lap 404: a menu es a lablec a telepites utan mutat ra.
  */
  {
    cimke: "Rólunk",
    kulcs: "footerText.about",
    oszlop: "informaciok",
    cim: "/rolunk",
    csakMagyar: true,
  },
  {
    cimke: "Cégtörténet",
    kulcs: "footerText.history",
    oszlop: "informaciok",
    cim: "/cegtortenet",
    csakMagyar: true,
  },
  /*
    A FOGYASZTOBARAT DOKUMENTUMAI (2026-10-05): a jogi szovegek mostantol a
    kirakat SAJAT oldalain allnak (`/jogi/<slug>`), a tartalmat a Fogyasztobarat
    adja. Az ASZF es az adatkezelesi tajekoztato ezzel kikerult a regi boltra
    mutato listabol (kartya a3e48575).
  */
  ...JOGI_DOKUMENTUMOK.map((d) => ({
    cimke: d.cim,
    kulcs: JOGI_KULCS[d.slug],
    oszlop: "informaciok" as const,
    cim: jogiOldal(d.slug),
  })),
  /*
    A HARMADIK HARMAD SAJAT OLDALRA KERULT (commerce-audit-p1, lablec, Balazs
    2026-10-27 18:04 UTC es acrobot 19:26 UTC): a Fizetes es a Szallitas oldal
    a regi bolt szovegevel (`regi-bolt-szovegek.ts`), a Kepes vasarloi
    tajekoztato a Fogyasztobarat widgetjevel. Eddig mind a harom a regi UNAS
    boltra mutatott. A sorrend a regi lableceé (Fizetés, Szállítás, Képes).
  */
  {
    cimke: "Fizetés",
    kulcs: "footerText.payment",
    oszlop: "informaciok",
    cim: "/fizetes",
  },
  {
    cimke: "Szállítás",
    kulcs: "footerText.shipping",
    oszlop: "informaciok",
    cim: "/szallitas",
  },
  {
    cimke: "Képes vásárlói tájékoztató",
    kulcs: "footerText.illustratedInfo",
    oszlop: "informaciok",
    cim: "/jogi/kepes-tajekoztato",
  },
] as const

/**
 * AKINEK MA NINCS MEGFELELOJE. A REGI BOLTBA visz, teljes cimmel.
 *
 * 2026-11-09 OTA URES (d707cf5f, acrobot 44902): az utolso tetel, a
 * "Kedvenceim", kikerult a lablecbol. A kirakatban nincs kivansaglista, es most
 * nem is epul; egy halott link a regi boltba rosszabb, mint a hianya. A lista
 * marad, mert az elesitesi kapu (`/api/health/lablec-linkek`) ebbol is olvas.
 */
export const REGI_BOLT_HIVATKOZASOK: readonly LablecHivatkozas[] = []

// `CEG` (the shop's own company data) lives in `@lib/ceg`: the dictionary reads it too, and this file imports the dictionary.
export { CEG } from "@lib/ceg"

/**
 * A "FIZETESI OPCIOK:" KEP AZ ALSO SORBAN (Balazs, 2026-10-27,
 * kirakat-lablec-kep): Google Pay, Apple Pay, Mastercard, Maestro, Visa.
 *
 * IDEIGLENES, CSAK A TESZT KIRAKATRA: a regi bolt lablecenek
 * kepernyokepebol kivagva (exchange/marka-sav-2026-10-27/referencia-lablec.png,
 * 472x96 pixel, retina-kepbol), nem a kartyatarsasagok fajljai. ELESITES ELOTT
 * a hivatalos jelvenyekre kell cserelni (Visa, Mastercard, Maestro, Apple Pay,
 * Google Pay; acrobot 36614). Ezert all a neveben, hogy ideiglenes.
 *
 * `srcMasNyelven` (9e7194e8): ugyanez a kep, csak a felirata angolul ("Payment options:"), a nem magyar lapokra. A
 * jelvenyek valtozatlanok, a feliratot a kirakat betujevel rajzoltuk ujra.
 */
export const FIZETESI_OPCIOK_KEP = {
  src: "/images/fizetesi-opciok-ideiglenes.png",
  srcMasNyelven: "/images/fizetesi-opciok-ideiglenes-en.png",
  alt: "Fizetési opciók: Google Pay, Apple Pay, Mastercard, Maestro, Visa",
  w: 472,
  h: 96,
} as const

/**
 * A KARTYATARSASAGOK HIVATALOS JELVENYEI (d707cf5f; Balazs 2026-10-27: Google Pay, Apple Pay, Mastercard, Maestro,
 * Visa; 2026-11-23: a Maestro kimarad, acrobot 59629, 59642). A penztar mind a negyet tudja: a kartyakat a Stripe, az Apple Payt es a Google Payt a Stripe Express Checkout
 * (`applePay`, `googlePay`: "auto").
 *
 * EGY JELVENY CSAK HIVATALOS FAJLBOL KERUL IDE, a marka sajat oldalarol, a mellette allo kommentben a forras, a
 * licencsor es a marka meret- es szabad-ter szabalya. Ahol a letoltes feltetel-elfogadassal jar (Apple Pay, Mastercard,
 * Maestro, Visa), az Balazs dontese (acrobot 47495, 47497): addig a `src` null. AMIG NINCS MEG MIND A NEGY, a lablec a
 * tartalek kepet mutatja (`FIZETESI_OPCIOK_KEP`), mert egy hianyos sor azt mondana a vevonek, hogy a hianyzo kartyat
 * nem fogadjuk el (acrobot 47497).
 */
export type FizetesiJelveny = {
  kulcs: string
  /** Markanev: nem forditando. */
  alt: string
  /** A hivatalos fajl a `public` alatt, vagy null, amig nincs meg. */
  src: string | null
  w: number
  h: number
}

export const FIZETESI_JELVENYEK: readonly FizetesiJelveny[] = [
  /*
    GOOGLE PAY: a hivatalos acceptance mark (google-pay-mark_800.svg, viewBox 1094x742; a Google fajlja CRLF
    sorvegu, sha256 9ddde73a0e3e8b16..., a repoban LF-re alakitva, mas valtozas nelkul: sha256 5ae800802bb6511e...).
    Forras: https://developers.google.com/pay/api/web/guides/brand-guidelines, "Download assets"
    (developers.google.com/static/pay/api/download-assets/Google-Pay-Acceptance.zip), letoltve 2026-11-11, a
    karanten-olvasoval atnezett oldal szerint feltetel-elfogadas es belepes nelkul. Licencsort az oldal nem ad.
    A szabalyok az oldalrol: szabad ter minden oldalon legalabb a nagy G magassaganak fele; nem lehet kisebb, mint a
    tobbi fizetesi jelveny, es nem mas meretu; szint, korvonalat nem szabad modositani. A fajl tartalma valtozatlan (csak svg,
    g, path elem, script es kulso hivatkozas nelkul).
  */
  {
    kulcs: "google-pay",
    alt: "Google Pay",
    src: "/images/fizetes/google-pay-mark.svg",
    w: 1094,
    h: 742,
  },
  /*
    APPLE PAY: az Apple hivatalos Apple Pay mark fajlja (Apple_Pay_Mark_RGB_041619.svg, viewBox 165.52107 x 105.9651,
    sha256 66baf110b86c1f1a...), Balazs toltotte le 2026-11-23-an, a feltetel-elfogadassal (acrobot 59625); a repoba
    bajtra valtozatlanul (csak svg, g, path elem, script es kulso hivatkozas nelkul). A szabalyok a
    developer.apple.com/apple-pay/marketing/ oldalrol (a karanten-olvasoval atnezve 2026-11-23): csak az Apple grafikaja,
    modositas, nyujtas, sarokradiusz-, arnyek-, forgatas- es szinvaltoztatas nelkul; a szabad ter legalabb a mark
    magassaganak negyede; nem lehet kisebb, mint a hasonlo formatumu tobbi fizetesi azonosito; a "Pay" szo nem fordithato.
    Az oldal "csak ha a kozlemeny fo temaja az Apple Pay" mondata a hirdetesi kozlemenyre szol; a lablec a tobbi kartya
    melletti elfogadasi jelzes, amire a "nem kisebb a tobbinel" sor vonatkozik (ertelmezes, a d707cf5f PR-ban kimondva).
  */
  {
    kulcs: "apple-pay",
    alt: "Apple Pay",
    src: "/images/fizetes/apple-pay-mark.svg",
    w: 166,
    h: 106,
  },
  /*
    MASTERCARD: a Mastercard Symbol hivatalos SVG-je (Mastercard Symbol - SVG/Artwork/ma_symbol.svg, viewBox 152.4 x 108,
    sha256 05df092590d7d56d...), Balazs toltotte le 2026-11-23-an a brand.mastercard.com Brand Centerbol (acrobot 59629);
    bajtra valtozatlanul (svg, g, path, rect es egy belso style a szinekhez; script es kulso hivatkozas nelkul). A szabalyok
    a csomag ket PDF-jebol (karanten-olvaso): a web-artwork quick reference guide szerint SVG-kent, img elemmel, tetszoleges
    meretben hasznalhato; a szinkodokat, a minimalis meretet es a vedoteret a brand.mastercard.com teljes iranyelve adja
    (READ-ME, 2020.09.28), ami innen nem olvashato. A MAESTRO kimarad (Balazs rabolintott, acrobot 59629).
  */
  {
    kulcs: "mastercard",
    alt: "Mastercard",
    src: "/images/fizetes/mastercard-symbol.svg",
    w: 152,
    h: 108,
  },
  // VISA: a Visa markaoldalai (www.visa.com, corporate.visa.com, www.visa.co.uk) es a docs.stripe.com az egress-kapun
  // nem jonnek at (merve 2026-11-23, karanten-olvaso --url), a Balazs-csomagban Visa fajl nincs: forras nelkul nem kerul
  // ide fajl. Amig a src null, a lablec a tartalek kepet mutatja (fizetesiLogok)
  { kulcs: "visa", alt: "Visa", src: null, w: 0, h: 0 },
]

/**
 * A lablec fizetesi logoi: ha mind a negy hivatalos jelveny megvan, azok a lista sorrendjeben, egysegesen `h-8` magasan
 * (a marka sajat szabalya a fajl melletti kommentben); amig barmelyik hianyzik, a tartalek kep.
 */
export function fizetesiLogok(
  jelvenyek: readonly FizetesiJelveny[] = FIZETESI_JELVENYEK,
) {
  const meglevo = jelvenyek.filter(
    (j): j is FizetesiJelveny & { src: string } => j.src !== null,
  )
  return meglevo.length === jelvenyek.length
    ? meglevo.map((j) => ({
        src: j.src,
        alt: j.alt,
        w: j.w,
        h: j.h,
        mag: "h-8",
      }))
    : [{ ...FIZETESI_OPCIOK_KEP, mag: "h-12" }]
}

/**
 * A LABLEC (ES A JOGI LAPOK) AZON LINKJEI, AMIK EGY ADOTT HOSZTRA MUTATNAK
 * (commerce-audit-p1, P1/11): az elesitesi kapu. A lablec ma a regi UNAS boltra
 * (`shop.acropora.hu`) mutat negy-ot, es a Fogyasztobarat-kapcsolo kikapcsolt
 * allasaban az ASZF es az adatkezelesi tajekoztato is oda visz (`maiBoltCim`).
 * A domainvaltas utan ez a host a SAJAT bolt: egy ilyen link onmagara mutatna, a
 * vevo a sajat boltjaban kapna a regi bolt tartalma helyett semmit.
 *
 * A KAPU: `GET /api/health/lablec-linkek?host=shop.acropora.hu` (az atallas ELOTT
 * is megkerdezheto) vagy parameter nelkul a szerver sajat hosztjara. Az elesitesi
 * lista kerdese: a szam nulla-e.
 */
export function lablecLinkekHoszton(
  host: string,
  fogyasztobarat: boolean = fogyasztobaratBekapcsolva(),
  rekordLinkek: readonly { cimke: string; cim: string }[] = [],
): { cimke: string; cim: string }[] {
  const mind: { cimke: string; cim: string }[] = [
    ...REGI_BOLT_HIVATKOZASOK.map((h) => ({ cimke: h.cimke, cim: h.cim })),
    // A LABLEC, AHOGY A LAP TENYLEG RAJZOLJA: az OS rekordjanak linkjei is. A kod
    // listaja egyedul nullat mondott akkor is, amikor a teszt OS rekordja ot linket
    // vitt a regi boltba (2026-11-19, murena merese).
    ...rekordLinkek.map((h) => ({ cimke: h.cimke, cim: h.cim })),
    // bekapcsolt Fogyasztobaratnal az ASZF es az adatkezeles a sajat oldalon all
    ...(fogyasztobarat
      ? []
      : JOGI_DOKUMENTUMOK.flatMap((d) =>
          d.maiBoltCim ? [{ cimke: d.cim, cim: d.maiBoltCim }] : [],
        )),
  ]
  const egyedi = new Map<string, { cimke: string; cim: string }>()
  for (const h of mind) egyedi.set(`${h.cimke}\u0000${h.cim}`, h)
  return Array.from(egyedi.values()).filter((h) => {
    try {
      return new URL(h.cim).host.toLowerCase() === host.toLowerCase()
    } catch {
      return false
    }
  })
}
