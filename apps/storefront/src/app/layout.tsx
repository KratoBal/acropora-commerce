import { getBaseURL } from "@lib/util/env"
import { a2Aktiv } from "@lib/util/a2-kapcsolo"
import { A2Provider } from "@modules/common/a2-context"
import { szervezetLd, webhelyLd } from "@lib/seo/strukturalt-adat"
import JsonLd from "@modules/common/components/json-ld"
import NavigaciosJelzo from "@modules/common/components/navigacios-jelzo"
import RumJelento from "@modules/common/components/rum-jelento"
import { merokodAzonositok } from "@lib/util/merokodok"
import { consentAlapSzkript } from "@lib/util/suti-hozzajarulas"
import FogyasztobaratWidget from "@modules/jogi/fogyasztobarat-widget"
import KulsoSzkriptHatar from "@modules/suti/kulso-szkript-hatar"
import Merokodok from "@modules/suti/merokodok"
import SutiAblak from "@modules/suti/suti-ablak"
import YoutubeBetolto from "@modules/common/components/youtube-betolto"
import { Metadata } from "next"
import localFont from "next/font/local"
import "styles/globals.css"
// A Figma Foundations tokenek (P1a): csak `--acr-*` valtozok, meglevo stilust nem irnak felul.
import "styles/acropora-tokens.css"
// A webshop megjelenese (Picasso, 2026-12-14): tipografiai szerepek, szin, tavolsag, mozgas tokenek; egy forras, lasd a fajl fejleceet
import "styles/megjelenes-tokenek.css"
// A termekoldal (A v2) megjelenese: a `data-lap="termek"` jelolore kotott szabalyok; a `globals.css` UTAN toltodik (azonos specificitas, a keso nyer)
import "styles/termek-megjelenes.css"
// A pénztár és a fiók mezoi (A v2): a `<html data-a2="true">` jelolore kotott szabalyok, szinten a `globals.css` UTAN
import "styles/mezok-megjelenes.css"

/**
 * A KET BETUTIPUS A TERVBOL JON, ES MERT ARANYBAN.
 *
 * A `tokenek-termeklap.json` a megrenderelt tervlapot kerdezte meg (nem képből
 * becsülte): a Space Grotesk 655 elemen áll, a JetBrains Mono 78-on. A második
 * a technikai értékeké -- teljesítmény, méret, cikkszám --, ahol az azonos
 * karakterszélesség olvashatóbb.
 *
 * A BETUK A REPOBOL JONNEK (`app/betuk/`, acrobot 26240, 2026-10-05). A
 * `next/font/google` a build alatt toltotte le oket a Google-tol, es a stage
 * buildje ezen ketszer is elakadt (`Cannot read properties of null (reading
 * 1)`, 10-03 es 10-05). A fajlok a `google/fonts` valtozo-sulyu forrasabol
 * vagva, ugyanazzal a latin + latin-ext tartomannyal; a forras, a parancs es a
 * visszameres a `betuk/FORRAS.md`-ben all. A vevo bongeszoje tovabbra sem
 * keresi meg a Google-t, es a valtozo-nevek valtozatlanok.
 */
const spaceGrotesk = localFont({
  src: "./betuk/space-grotesk.woff2",
  weight: "300 700",
  display: "swap",
  variable: "--terv-betu-fo",
  /*
    NEM TOLTODIK ELO (commerce-audit-p1, T2, 2026-10-27). A vilagos vilagban
    (`[data-vilag="vilagos"]`, a bolt kerete) a `--terv-betu-fo-lanc` a Hankenre
    mutat (`acropora-tokens.css`), tehat a Space Groteszet csak a SOTET terméklap
    es a kosar sorai viselik. Minden lapon elotoltve versenyzett a hero H1
    betujevel (a mobil LCP-elemmel). A betu ott is betoltodik, ahol kell
    (`display: swap`): az elso festes nem varja meg.
  */
  preload: false,
})

const jetBrainsMono = localFont({
  src: "./betuk/jetbrains-mono.woff2",
  weight: "100 800",
  display: "swap",
  variable: "--terv-betu-mono",
  // ugyanaz, mint a Space Groteszet: csak a sotet terméklap es a kosar viseli
  preload: false,
  // monospace betunek nincs illo Arial- vagy Times-tartaleka
  adjustFontFallback: false,
})

/**
 * A HARMADIK BETU, ES A LEGKISEBB TETEL: a tervben NEGY elemen all, dolt
 * alcimeken. Ez a legkonnyebben kihagyhato -- es epp ezert kell kimondani,
 * hogy miert van itt: a tipografia nelkule nem "majdnem kesz", hanem hianyos,
 * es a kovetkezo olvaso azt hinne, hogy megvan.
 *
 * A meres ugyanabbol a forrasbol jon, mint a masik ketto (a megrenderelt terv
 * szamitott stilusai), es a negyes szam a sulyat is megadja: ez a HANGSULY
 * betuje, nem a torzsszovege.
 */
const newsreader = localFont({
  src: "./betuk/newsreader.woff2",
  weight: "200 800",
  style: "normal",
  display: "swap",
  variable: "--terv-betu-kiemelt",
  /*
    NEM TOLTODIK ELO (2026-12-28, nautilus merese, acrobot 85312). A mai (A v2) megjelenesben ezt a betut csak az ajandekkartya-lap
    cimsora viseli (kodban es a teszt bolt 14 lapjan merve), az elotoltes megis minden lapon lehozta: mobilon a kezdolap es a termeklap fo
    tartalma 2,6 helyett 1,7 s elotoltes nelkul (tudastar-cikk 4,5 -> 3,5 s). Az ajandekkartya-lap ugyanugy lehozza, amikor kell.
    Az alabbi T1 indok a REGI kezdolapra allt.
  */
  preload: false,
  /*
    ELOTOLTVE VOLT (commerce-audit-p0, T1, 2026-10-27). A 10-07-i mereskor a
    `font-kiemelt` csak a kosarban allt, ezert volt `preload: false`. A 10-20-i
    kezdolap ota a hero H1 es minden savcim ezt a betut viseli, es a Lighthouse
    szerint a mobil kezdolap LCP-eleme maga a H1: 5,6 s LCP, ebbol 2160 ms a
    kirajzolas kesese, mert a szoveg a beture var (audit 02-teljesitmeny, T1).
    CSAK A NORMAL fajl (196 KB) toltodik elo; a dolt kulon hivas, alabb.
  */
  adjustFontFallback: "Times New Roman",
})

/**
 * A DOLT NEWSREADER KULON HIVAS, MERT A `preload` HIVASONKENT ALL, NEM FAJLONKENT.
 * A `next/font/local` egy `src`-tombbol MINDEN fajlt elotolt, ha a hivas elotolt,
 * a dolt (220 KB) pedig csak a velemenyek idezetein all, a kezdolap aljan. A
 * `.font-kiemelt.italic` szabaly (`globals.css`) ide kapcsolja azt az egy
 * helyet; kulon csalad, mert ket hivas ket nevet kap.
 */
const newsreaderItalic = localFont({
  src: "./betuk/newsreader-italic.woff2",
  weight: "200 800",
  style: "italic",
  display: "swap",
  variable: "--terv-betu-kiemelt-dolt",
  preload: false,
  adjustFontFallback: "Times New Roman",
})

/**
 * A FIGMA FOUNDATIONS BETUJE (P1b, 2026-09-29): a fejlec minden lapon ebbol all,
 * ezert itt, globalisan toltodik be. A `--acr-font-hanken` valtozot a
 * `--acr-font-sans` token olvassa; mas stilus nem hivatkozik ra, tehat a tobbi
 * lap betukeszlete nem valtozik.
 */
const hankenGrotesk = localFont({
  src: "./betuk/hanken-grotesk.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--acr-font-hanken",
})

/**
 * A LATIN FAJNEV DOLT HANKENJE (Picasso terve: "a latin fajnev dolt Hanken"). Csak a `latin` tartomany (a fajnevek ASCII betuk), ~35 KB, nem tolt elo; a
 * hianyzo jel (ekezetes betu a dolt szovegben) az allo Hankenbol jon. Forras: `@fontsource-variable/hanken-grotesk` 5.3.1 (SIL OFL 1.1), lasd `betuk/FORRAS.md`.
 */
const hankenGroteskDolt = localFont({
  src: "./betuk/hanken-grotesk-italic.woff2",
  weight: "100 900",
  style: "italic",
  display: "swap",
  variable: "--acr-font-hanken-dolt",
  preload: false,
})

export const metadata: Metadata = {
  metadataBase: new URL(getBaseURL()),
}

export default function RootLayout(props: { children: React.ReactNode }) {
  return (
    /*
     * EGY NYELV: a bolt magyar. A starterben itt `lang="en"` allt -- az egesz
     * dokumentum angolnak vallotta magat, ami a felolvaso-programoknak, a
     * bongeszo forditas-ajanlatanak es a keresoknek egyarant szol.
     *
     * A LATSZO SZOVEG NAGY RESZE MA MEG ANGOL (merve 2026-09-07: 39 szoveg a
     * mai hatokorben), tehat a ket dolog atmenetileg ellentmond egymasnak. A
     * helyes sorrend megis ez: a `lang` a bolt nyelvet mondja meg, nem a mai
     * forditottsagi allapotot.
     */
    <html
      lang="hu"
      data-mode="light"
      // a `<head>` szkriptje (`consentAlapSzkript`) dontott latogatonal a `data-suti-dontes` jelolot teszi ide a hidratalas elott (T10); ez csak ennek az elemnek a sajat attributumaira szol
      suppressHydrationWarning
      // az A v2 megjelenes kapcsoloja (futasidoben olvasva, mint a lapoke): ez kapcsolja a `mezok-megjelenes.css` szabalyait; hianyzik: semmi nem valtozik
      data-a2={a2Aktiv(process.env) ? "true" : undefined}
      className={`${spaceGrotesk.variable} ${jetBrainsMono.variable} ${newsreader.variable} ${newsreaderItalic.variable} ${hankenGrotesk.variable} ${hankenGroteskDolt.variable}`}
    >
      <head>
        {/*
          GOOGLE CONSENT MODE V2 ALAPALLAPOT (d5515c7d): minden jel `denied`,
          MINDEN MAS SZKRIPT ELOTT; tarolt dontesnel rogton frissit. Meroeszkoz
          nincs bekotve (`lib/util/suti-hozzajarulas.ts`).
        */}
        <script
          id="consent-mode-alap"
          dangerouslySetInnerHTML={{ __html: consentAlapSzkript() }}
        />
      </head>
      <body>
        <A2Provider ertek={a2Aktiv(process.env)}>
          {/* FE-2a: a bolt es a webhely minden lapon, az elso HTML-ben */}
          <JsonLd adat={szervezetLd(getBaseURL())} />
          <JsonLd adat={webhelyLd(getBaseURL())} />
          {/* a kattintott link lapja uton van: sav a lap tetejen (`szandek-link`) */}
          <NavigaciosJelzo />
          {/* a zart lapok (penztar, fiok, jelszo, levelbol nyilo lap) kulso szkript nelkuli dokumentumban nyilnak */}
          <KulsoSzkriptHatar />
          <main className="relative">{props.children}</main>
          {/* a Fogyasztobarat widgetje (Balazs kerese, 2026-10-05), a nyitott lapokon (`lib/util/kulso-szkript.ts`) */}
          <FogyasztobaratWidget />
          {/* FE-7 RUM: a Core Web Vitals a /api/rum utra, oldaltipusonkent */}
          <RumJelento />
          {/* a suti-hozzajarulas ablaka minden lapon (d5515c7d) */}
          <SutiAblak />
          {/* a merokodok (GA4, Ads, Meta pixel) CSAK hozzajarulassal es csak beallitott azonositoval (dc8cabd2) */}
          <Merokodok {...merokodAzonositok(process.env)} />
          {/* a leirasokba agyazott YouTube-videok kattintasra toltodnek (dc8cabd2) */}
          <YoutubeBetolto />
        </A2Provider>
      </body>
    </html>
  )
}
