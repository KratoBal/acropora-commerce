import Image from "next/image"
import { Fragment } from "react"

import { nyitvatartasNyelven } from "@lib/ceg"
import { translator, type Translate } from "@lib/i18n/dictionary"
import type { Locale } from "@lib/i18n/locale"
import { STORE_NAME } from "@lib/store"
import { GLS_LOGO } from "@lib/util/gls"
import { FOXPOST_LOGO_UT } from "@modules/checkout/components/foxpost-logo"
import { STRIPE_LOGO_UT } from "@modules/checkout/components/stripe-logo"
import { Text } from "@modules/common/components/ui"

import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { SutiBeallitasGomb } from "@modules/suti/suti-beallitas-gomb"
import { SutyerakLablecHivatkozas } from "@modules/sutyerak/lablec-hivatkozas"

import { HirlevelSor } from "./hirlevel-sor"
import { CEG, FIZETESI_OPCIOK_KEP, fizetesiLogok } from "./hivatkozasok"
import { INFORMACIOK, type LablecAdat } from "./lablec-adat"

export type LablecKeretProps = {
  lablec: LablecAdat
  /** A lap nyelve; alapertek magyar (az OS elonezete magyar). */
  locale?: Locale
  /**
   * A lap forditoja az OS-ben atirt vevoi szovegekkel (`vevoiForditas`, kartya 7bfca4eb): a kirakat lablece adja. Az OS
   * elonezete (kliens-komponens) nem adja, ott a szotar szovege all.
   */
  t?: Translate
  /**
   * AZ A v2 MEGJELENES (Picasso 2026-12-14): a cimek es a linkek mondatkezdok, a hirlevel gombja korvonalas. KAPCSOLO MOGOTT (`ACROPORA_A2_AKTIV`, a `Footer` olvassa futasidoben): kapcsolo nelkul a regi
   * (nagybetus) lablec marad a regi oldalakon es a penztaron (barracuda 72136, acrobot 72138, mint a #1007-nel). Hianyzik: a regi.
   */
  a2?: boolean
  /**
   * A PENZTAR SZUKITETT LABLECE (Picasso 73018, acrobot 73019: a szukitett fejlec folytatasa): csak az A v2-ben (`a2` kell hozza), es csak jogi linkek (az Informaciok oszlop), a ceges elerhetoseg, a
   * fizetesi logok, a suti-gomb es az also sor; NINCS hirlevel, bemutatkozo, kozossegi link es mas oszlop (fizeteskor semmi nem viszi el a vevot). Hianyzik, vagy a kapcsolo nelkul: a teljes lablec.
   */
  szukitett?: boolean
  /**
   * The shop offers MPL delivery: "MPL" then stands among the carriers. Missing (the OS preview) means not shown.
   */
  mpl?: boolean
}

/**
 * A FIX ALSO SOR (Balazs, 2026-10-27, kirakat-lablec-kep): a szallitok, a
 * fizetesi szolgaltato es a kartyak. NEM szerkesztheto, az OS nem kuldi. Az
 * Arukereso, az Olcsobbat es a SimplePay a regi boltban itt allt, de ide nem
 * kerul (a SimplePay kikerult, csak Stripe van).
 *
 * A meret a magassagot rogziti, a szelesseg a logo sajat aranyabol jon.
 */
/*
  A NEVEK MARKANEVEK, NEM FORDITANDO SZOVEGEK; a fizetesi opciok kepe az
  egyetlen, aminek a leirasa nyelvfuggo (`FIZETESI_OPCIOK_KEP.alt`, lent a
  `footer.paymentAlt` kulcs).
*/
const ALSO_LOGOK = [
  {
    src: FOXPOST_LOGO_UT,
    alt: "FOXPOST – Packeta Group",
    w: 889,
    h: 335,
    mag: "h-12",
  },
  { src: GLS_LOGO.altalanos, alt: "GLS", w: 260, h: 88, mag: "h-6" },
  { src: STRIPE_LOGO_UT, alt: "Stripe", w: 360, h: 150, mag: "h-10" },
  // a kartyatarsasagok hivatalos jelvenyei, amig nincs meg mind az ot: a tartalek kep (d707cf5f)
  ...fizetesiLogok(),
]

/**
 * A LABLEC MAGA, ADATBOL. Szerveroldalon a `Footer` hivja (lekeri a kezdolap
 * rekordjat), az OS elo elonezete kliensoldalon, a KAPOTT (mentetlen)
 * rekordbol: ugyanaz a komponens, nincs masolat.
 *
 * A SZERKEZET A REGI BOLT LABLECE (exchange/marka-sav-2026-10-27/
 * referencia-lablec.png): harom link-oszlop es a ceges oszlop egy sorban,
 * alattuk a fix logosor. A Kollekciok oszlop es a bolt nevevel nyito bal oszlop
 * ezzel kikerult; a bemutatkozas es a kozossegi linkek csak akkor kapnak sort,
 * ha az OS-ben ki vannak toltve.
 */
export function LablecKeret({
  lablec,
  locale = "hu",
  t = translator(locale),
  a2 = false,
  szukitett = false,
  mpl = false,
}: LablecKeretProps) {
  const nyitvatartas = nyitvatartasNyelven(locale)
  const szuk = a2 && szukitett
  const oszlopok = szuk
    ? lablec.oszlopok.filter((o) => o.azonosito === INFORMACIOK)
    : lablec.oszlopok
  return (
    /*
      A LABLEC SIKJA A TERV TOKENJEN ALL, NEM A STARTER OSZTALYAN.

      === MIERT NEM EGY BEEGETETT SOTET ERTEK ===

      acrobot 2026-09-08 22:21-kor a SOTET valtozatot dontotte el
      (`oklch(0.17 0.016 250)`), es az indoka a KOVETKEZETESSEG volt: a
      fejlec-sav mar sotet, tehat a lap ket vege ne kulonbozzon ugyanabban a
      szerepben (navigacio).

      A PREMISSZAT LEMERTEM AZ ELO LAPON (2026-09-08 22:34, staging,
      `agents/murena/scripts/sikok.cjs`), es MA NEM ALL:

          FEJLEC   rgb(255, 255, 255)   -- feher
          a fejlec osei kozott NINCS data-vilag
          a `data-vilag="sotet"` csak a lapon BELUL all

      A fejlec sajat fejlece ugyanezt mondja: "MA A FEJLEC MINDIG VILAGOS...
      a `data-vilag` jelolot a vaz teszi ki a lapon BELUL, a fejlec pedig a
      `(main)` elrendezesben all, a lap FOLOTT."

      Vagyis egy beegetett sotet lablec MA a feher fejlec ala kerulne, es a lap
      ket vege epp attol kulonbozne, amit a dontes el akart kerulni.

      === EZERT AMIT EZ A KOR CSINAL: A SIKOT VILAG-FUGGOVE TESZI ===

      A `--terv-hatter` vilagonkent MAS erteket vesz fel (0.99 vilagosban,
      0.17 sotetben), es a fejlec is PONTOSAN ezt hasznalja. Ugyanaz a token,
      ugyanaz a mechanizmus: ha a lablec valaha sotet vilagba kerul, magatol
      sotet lesz -- egy szam beegetese nelkul.

      MA EZ NEM VALTOZTAT SEMMIT LATHATOAN, es ez merve van, nem feltetelezve:
      a `globals.css` `body` szabalya MAR `background: var(--terv-hatter)`, es a
      lablec sajat hattere eddig atlatszo volt (merve az elo lapon:
      `rgba(0, 0, 0, 0)`). Vagyis pontosan ezt a szint mutatta at eddig is --
      most csak sajat jogan viseli, ahelyett hogy a body-tol orokolne.

      A KULONBSEG AKKOR JON ELO, amikor a lablec sotet vilagba kerul: a body
      globalis, a lablec pedig sajat hatokort kaphat. A sotetre allitas ezutan
      EGY jelolo, nem egy atiras.
    */
    <footer
      className="w-full border-t"
      style={{
        background: "var(--terv-hatter)",
        borderColor: "var(--terv-keret)",
      }}
      data-testid="lablec-sik"
    >
      {/* A HIRLEVEL-SOR a lablec tetejen, ahogy a regi boltban; az OS kikapcsolhatja. */}
      {lablec.hirlevel && !szuk ? (
        <HirlevelSor hirlevel={lablec.hirlevel} locale={locale} a2={a2} />
      ) : null}
      <div
        className="mx-auto flex w-full max-w-[1440px] flex-col px-4 lg:px-16"
        data-testid="lablec-konteiner"
      >
        {!szuk && (lablec.bemutatkozo || lablec.kozossegi.length > 0) ? (
          <div
            className="flex flex-col gap-y-3 pt-16"
            style={{ color: "var(--terv-szoveg-halvany)" }}
            data-testid="lablec-bemutatkozo-sor"
          >
            {lablec.bemutatkozo ? (
              <div
                className="txt-small flex max-w-3xl flex-col gap-y-2 [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                data-testid="footer-bemutatkozo"
                dangerouslySetInnerHTML={{ __html: lablec.bemutatkozo }}
              />
            ) : null}
            {lablec.kozossegi.length > 0 ? (
              <ul
                className="txt-small flex flex-wrap gap-x-4 gap-y-1"
                data-testid="footer-kozossegi"
              >
                {lablec.kozossegi.map((k) => (
                  <li key={k.nev}>
                    <a
                      className="hover:text-terv-szoveg"
                      href={k.href}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {k.nev}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        {/*
          A KATEGORIA-RACS 2026-09-09 OTA NINCS A LABLECBEN (Balazs: "ez nem
          legordul ez ott van. nem kell"): a kategoriak a fejlec menujeben
          allnak. A lablec ezert sem a regiot, sem a kategoria-fat nem kerdezi.
        */}
        <div
          className={
            szuk
              ? "grid w-full min-w-0 grid-cols-1 gap-10 py-10 text-small-regular xsmall:grid-cols-2"
              : "grid w-full min-w-0 grid-cols-1 gap-10 py-16 text-small-regular xsmall:grid-cols-2 lg:grid-cols-4"
          }
          data-testid="lablec-oszlopok"
        >
          {oszlopok.map((oszlop) => (
            <div className="flex flex-col gap-y-3" key={oszlop.azonosito}>
              {/*
                AZ OSZLOPCIMEK ES A LINKEK 2026-12-14 OTA MONDATKEZDOK (Picasso, Balazs: nincs ritkitott nagybetus cimke): a bolt HTML-jeben vegyes kisbetusek, a
                korabbi stiluslap alakitotta nagybetuve oket. A cim a h3 szerep, a linkek a torzs szerep.
              */}
              <span
                className={
                  a2
                    ? "font-text text-h3"
                    : "txt-small-plus uppercase tracking-wide"
                }
                style={{ color: "var(--terv-szoveg)" }}
              >
                {oszlop.cim}
              </span>
              <ul
                className={
                  a2
                    ? "grid grid-cols-1 gap-2 font-text text-body"
                    : "grid grid-cols-1 gap-2 txt-small uppercase tracking-wide"
                }
                style={{ color: "var(--terv-szoveg-halvany)" }}
                data-testid={`footer-oszlop-${oszlop.azonosito}`}
              >
                {oszlop.linkek.map((t) => (
                  <li key={`${oszlop.azonosito}-${t.cimke}-${t.href}`}>
                    {/*
                      A SAJAT UTVONAL `LocalizedClientLink`-et kap, mert az
                      teszi ele az orszagkodot. A KULSO cim TELJES, es egy
                      sima horgony viszi.
                    */}
                    {t.sajat ? (
                      <LocalizedClientLink
                        className="hover:text-terv-szoveg"
                        href={t.href}
                        data-testid="footer-sajat-link"
                      >
                        {t.cimke}
                      </LocalizedClientLink>
                    ) : (
                      <a
                        className="hover:text-terv-szoveg"
                        href={t.href}
                        data-testid="footer-regi-bolt-link"
                      >
                        {t.cimke}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {/*
            A CEGES OSZLOP FIX (Balazs, 2026-10-27: "ha valtozik, mi irjuk at"):
            a `CEG`-bol, az OS nem irja felul.
          */}
          <div className="flex flex-col gap-y-3" data-testid="footer-ceg">
            <span
              className={
                a2
                  ? "font-text text-h3"
                  : "txt-small-plus uppercase tracking-wide"
              }
              style={{ color: "var(--terv-szoveg)" }}
            >
              {CEG.nev}
            </span>
            <address
              className="not-italic txt-small flex flex-col gap-y-1"
              style={{ color: "var(--terv-szoveg-halvany)" }}
            >
              <span>{CEG.cim}</span>
              <a
                className="erintocel hover:text-terv-szoveg"
                href={`tel:${CEG.telefon.replace(/[^+\d]/g, "")}`}
              >
                {CEG.telefon}
              </a>
              <a
                className="erintocel hover:text-terv-szoveg"
                href={`mailto:${CEG.email}`}
              >
                {CEG.email}
              </a>
            </address>
            <div
              className="txt-small flex flex-col gap-y-1"
              style={{ color: "var(--terv-szoveg-halvany)" }}
              data-testid="footer-nyitvatartas"
            >
              <span>
                {t("footer.openingHours")} {nyitvatartas[0]}
              </span>
              {nyitvatartas.slice(1).map((sor) => (
                <span key={sor}>{sor}</span>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div
        className="w-full border-t"
        style={{ borderColor: "var(--terv-keret)" }}
        data-testid="lablec-also-sav"
      >
        <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center gap-y-4 px-4 py-6 lg:px-16">
          <ul
            className="flex flex-wrap items-center justify-center gap-x-10 gap-y-4"
            data-testid="lablec-logosor"
          >
            {ALSO_LOGOK.map((logo) => (
              <Fragment key={logo.src}>
                <li>
                  <Image
                    // the payment picture has its heading drawn in it: outside Hungarian its English twin stands there
                    src={
                      logo.src === FIZETESI_OPCIOK_KEP.src && locale !== "hu"
                        ? FIZETESI_OPCIOK_KEP.srcMasNyelven
                        : logo.src
                    }
                    alt={
                      logo.src === FIZETESI_OPCIOK_KEP.src
                        ? t("footer.paymentAlt")
                        : logo.alt
                    }
                    width={logo.w}
                    height={logo.h}
                    className={`${logo.mag} w-auto`}
                  />
                </li>
                {/* no official MPL logo file is published, so the name stands in the row as text */}
                {mpl && logo.src === GLS_LOGO.altalanos ? (
                  <li
                    className="flex h-6 items-center text-xl font-bold leading-none"
                    style={{ color: "var(--terv-szoveg)" }}
                    data-testid="lablec-mpl"
                  >
                    MPL
                  </li>
                ) : null}
              </Fragment>
            ))}
          </ul>
          {/* a suti-dontes itt nyithato ujra es vonhato vissza (d5515c7d) */}
          <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-2">
            <SutiBeallitasGomb felirat={t("cookieConsent.footerButton")} />
            {/* draws nothing where the shop chat is not on the page or is switched off */}
            <SutyerakLablecHivatkozas />
          </div>
          <Text
            className="txt-compact-small"
            style={{ color: "var(--terv-szoveg-halvany)" }}
            data-testid="footer-also-sor"
          >
            {lablec.alsoSor ??
              t("footer.rights", {
                year: new Date().getFullYear(),
                name: STORE_NAME,
              })}
          </Text>
        </div>
      </div>
    </footer>
  )
}
