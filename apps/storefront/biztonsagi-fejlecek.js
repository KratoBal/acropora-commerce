/**
 * A KIRAKAT BIZTONSAGI FEJLECEI (commerce-audit-p0, B1, P0; audit
 * 04-biztonsag). Merve 2026-10-27 a teszt kirakaton: a HTML-valaszokban egyetlen
 * biztonsagi fejlec sem volt (CSP, HSTS, frame-ancestors, nosniff,
 * Referrer-Policy, Permissions-Policy), a fejlec-vizsgalok F-et adtak volna.
 *
 * MIERT `next.config` ES NEM MIDDLEWARE: ezek allo ertekek, es a `next.config`
 * `headers()`-e minden valaszra rakja, az ISR-gyorsitotarbol kiszolgaltakra
 * is. A kivetel az ELONEZETI utvonal (lasd lent), amelynek fejlecet a
 * middleware allitja futasidoben (`lib/util/kezdolap-elonezet.ts`).
 *
 * === AMIT EZ A FAJL NEM TESZ ===
 *
 * - A CSP TELJES SZABALYA csak JELENTO uzemmodban megy
 *   (`Content-Security-Policy-Report-Only`): a Next beagyazott szkriptjei miatt
 *   `'unsafe-inline'` kell, a harmadik felek (Fogyasztobarat, Stripe, Foxpost,
 *   GLS, YouTube: a youtube-nocookie.com, kattintasra, lasd `lib/util/youtube-helyorzo.ts`) tenyleges forrasait pedig csak egy valodi bongeszo mutatja
 *   meg. A jelentes a kirakat sajat vegpontjara megy (`/api/csp-jelentes`: `report-uri` es `report-to`, 2026-12-14), amely egy JSON sort ir a naplojaba;
 *   az ervenyesito CSP a gyujtes UTAN kovetkezik. Az audit is ezt kerte
 *   („CSP eloszor Report-Only modban”).
 * - Az ERVENYESITETT CSP egyetlen iranyelvet hordoz: `frame-ancestors 'self'`
 *   (a bolt ne teheto idegen oldal keretebe). Az `X-Frame-Options` NINCS: a
 *   `frame-ancestors` felulirja, es az XFO az OS-iframe-es elonezetet is
 *   megtorne.
 * - `preload` NINCS a HSTS-en: az csak az eles domain vegleges beallitasa utan
 *   kerheto, es egy ev alatt nem vonhato vissza.
 * - A `X-Powered-By` levetele a `next.config`-ban (`poweredByHeader: false`).
 *
 * === AZ ELONEZETI UTVONAL KIMARAD A `frame-ancestors 'self'` ALOL ===
 *
 * A kezdolap elo elonezete (`/{orszagkod}/kezdolap-elonezet`) az OS iframe-ben
 * nyilik, es a sajat `frame-ancestors <OS cime>` fejlecet a middleware adja.
 * Ha ide is `'self'` kerulne, az OS-ben ures keret latszana. A kizaras egy
 * negativ elojovetes a `source`-ban; a mintat a spec a middleware sajat
 * `elonezetiUt` fuggvenyevel veti ossze.
 *
 * === A PERMISSIONS-POLICY NEM TILTHAT MINDENT ===
 *
 * A Foxpost atveteli pont keresoje iframe, es `allow="geolocation"`-t kér
 * (`foxpost-kereso/index.tsx`). A felso szintu `geolocation=()` ezt is
 * letiltana, a „kozeli pont” gomb csendben megszunne. Ezert a fold-helymeghatarozas
 * a sajat eredetnek ES a Foxpost keresonek marad; a kamera es a mikrofon tilos.
 * A `payment` iranyelvhez nem nyulunk: az alapertelmezes a Stripe keretek
 * `allow` attributumaval mukodik.
 */

/** A CSP-jelentesek vegpontja es a Reporting API neve; a kirakat sajat utvonala (`app/api/csp-jelentes`). */
const CSP_JELENTES_UT = "/api/csp-jelentes"
const CSP_JELENTES_NEV = "csp-vegpont"

/** A Foxpost atveteli pont kereso eredete (`foxpost-kereso/index.tsx`). */
const FOXPOST = "https://cdn.foxpost.hu"
// the YouTube row of the A v2 homepage: the thumbnails of the channel's videos (card e9517f61)
const YOUTUBE_KEP = "https://i.ytimg.com"
/**
 * A GLS CSOMAGPONT-KERESO (B1 elokeszites, merve 2026-12-16 valodi bongeszon a teszt kirakaton: a "GLS csomagpont" szallitasi modnal): NEM iframe, hanem
 * a `map.gls-hungary.com` szkriptje (`widget/gls-dpm*.js`) tolti be magat a lapba, onnan kerdezi le a pontokat (`data/deliveryPoints/hu.json`, a nyelvi
 * fajlok) es a betuit (`widget/fonts/*.woff2`); a terkep csempei az OpenStreetMapbol jonnek. A jelento mod ezt szkript-, kapcsolat-, betu- es kep-
 * sertesnek mutatta, tehat az ERVENYESITETT szabaly nelkuluk megtorne a GLS csomagpont-valasztast. A `frame-src` listaban a GLS mar ott volt (a regi
 * iframe-os feltevesbol), az nem pusztit.
 */
const GLS = "https://map.gls-hungary.com"
const OSM_CSEMPE = "https://*.tile.openstreetmap.org"

/**
 * A kezdolap-elonezet eleresi utja, az orszagkoddal (`/hu/kezdolap-elonezet`).
 * A `source` ELOJOVETELE ezt zarja ki; a minta es a middleware egyezeset a
 * spec merie.
 */
const ELONEZET_KIVETEL = "(?![a-z]{2}/kezdolap-elonezet/?$)"

/** Egy cimbol az origin; egyebkent `null` (nem lesz belole forras a CSP-ben). */
function origin(cim) {
  try {
    return new URL(cim ?? "").origin
  } catch {
    return null
  }
}

/**
 * AZ OS KEP-ORIGINJE (cac48419 "Friss a boltbol", acrobot 75726): a kezdolap `fresh_posts` soranak kepeit az OS a SAJAT cikk-kepuzletebol szolgalja ki
 * (`ARTICLE_IMAGE_PUBLIC_BASE_URL` az OS-en, pl. `https://api-staging.acropora.hu`), nem a Medusa-rol. Az ERVENYESITETT CSP-ben ez az origin a `img-src`-ben
 * nelkul a kepek blokkolodnak. CSAK egy ertelmes `https` origin lesz belole (a `ACROPORA_OS_KEP_ORIGIN` pontosan `https://host[:port]`: se utvonal, se
 * joker, se `http`, se tobb host), mas ertek mellett nincs forras: egy elgepelt vagy tagabb ertek nem nyithat meg tobbet, mint amit a vegso kep tenyleg ker.
 * Az `headers()` epitesi idoben olvassa: a telepitesnek az epitesi (build-arg) es a futasi kornyezetben ugyanazt az erteket kell latnia.
 */
function osKepOrigin(env) {
  const nyers = (env.ACROPORA_OS_KEP_ORIGIN ?? "").trim()
  if (!nyers) return null
  try {
    const url = new URL(nyers)
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !nyers.includes("*") &&
      nyers.replace(/\/$/, "") === url.origin
      ? url.origin
      : null
  } catch {
    return null
  }
}

/**
 * A MEROKODOK HOSZTJAI (dc8cabd2), CSAK ha az azonosito be van allitva: azonosito nelkul a kirakat semmit nem toltene be,
 * tehat a szabalyban sem all ezekre forras. Ez jelento mod: a lista a Google es a Meta dokumentalt hosztjai, az erveny-
 * esito CSP elott valodi bongeszon kell mernie.
 */
function merokodForrasok(env) {
  const van = (nev) => (env[nev] ?? "").trim() !== ""
  const google =
    van("NEXT_PUBLIC_GA_MEASUREMENT_ID") || van("NEXT_PUBLIC_GOOGLE_ADS_ID")
  const ads = van("NEXT_PUBLIC_GOOGLE_ADS_ID")
  const meta = van("NEXT_PUBLIC_META_PIXEL_ID")
  return {
    script: [
      ...(google ? ["https://www.googletagmanager.com"] : []),
      ...(meta ? ["https://connect.facebook.net"] : []),
    ],
    connect: [
      ...(google
        ? [
            "https://*.google-analytics.com",
            "https://*.analytics.google.com",
            "https://*.googletagmanager.com",
          ]
        : []),
      ...(ads
        ? [
            "https://www.googleadservices.com",
            "https://googleads.g.doubleclick.net",
            "https://www.google.com",
          ]
        : []),
      ...(meta
        ? ["https://www.facebook.com", "https://connect.facebook.net"]
        : []),
    ],
    img: [
      ...(google
        ? ["https://*.google-analytics.com", "https://*.googletagmanager.com"]
        : []),
      ...(ads
        ? ["https://googleads.g.doubleclick.net", "https://www.google.com"]
        : []),
      ...(meta ? ["https://www.facebook.com"] : []),
    ],
  }
}

/** A teljes szabaly, CSAK jelento modban. */
function jelentoCsp(env) {
  const hatter = origin(env.NEXT_PUBLIC_MEDUSA_BACKEND_URL)
  const sajat = hatter ? [hatter] : []
  const osKep = osKepOrigin(env)
  const mero = merokodForrasok(env)
  const irany = (nev, ...forrasok) => [nev, ...forrasok].join(" ")
  return [
    irany("default-src", "'self'"),
    irany(
      "script-src",
      "'self'",
      "'unsafe-inline'",
      "https://js.stripe.com",
      "https://admin.fogyasztobarat.hu",
      GLS,
      ...mero.script,
    ),
    irany(
      "style-src",
      "'self'",
      "'unsafe-inline'",
      "https://fonts.googleapis.com",
    ),
    irany("font-src", "'self'", "data:", "https://fonts.gstatic.com", GLS),
    irany(
      "img-src",
      "'self'",
      "data:",
      "blob:",
      ...sajat,
      ...(osKep ? [osKep] : []),
      FOXPOST,
      "https://*.stripe.com",
      YOUTUBE_KEP,
      GLS,
      OSM_CSEMPE,
      ...mero.img,
    ),
    irany(
      "connect-src",
      "'self'",
      ...sajat,
      "https://api.stripe.com",
      // a Stripe fizetesi mezo a megjelenes `fonts.cssSrc` stiluslapjat a lapon at kerdezi le (stripe-megjelenes.ts, STRIPE_BETUK):
      // a jelento mod ezt connect-src serteskent jelentette, clover es endive Stripe.js vonalon egyarant (2026-11-23)
      "https://fonts.googleapis.com",
      "https://admin.fogyasztobarat.hu",
      GLS,
      ...mero.connect,
    ),
    irany(
      "frame-src",
      "https://js.stripe.com",
      "https://hooks.stripe.com",
      "https://www.youtube-nocookie.com",
      FOXPOST,
      "https://map.gls-hungary.com",
    ),
    irany("object-src", "'none'"),
    irany("base-uri", "'self'"),
    irany("form-action", "'self'"),
    irany("frame-ancestors", "'self'"),
    // A JELENTES CELJA (barracuda eles elotti lista 4.2): enelkul a Report-Only csak a vevo bongeszojenek konzoljaban jelzett, senki nem latta. `report-uri` a Firefoxnak es a
    // Safarinak, `report-to` (a `Reporting-Endpoints` fejleccel) a Chrome-nak; a vegpont a kirakat sajat naploja (`app/api/csp-jelentes`).
    irany("report-uri", CSP_JELENTES_UT),
    irany("report-to", CSP_JELENTES_NEV),
  ].join("; ")
}

/**
 * AZ ERVENYESITO MOD (B1, acrobot 74973, 2026-12-16): `CSP_ERVENYESITES=true`, PONTOSAN ez, es csak a TESZT kirakaton. Ilyenkor a TELJES szabaly
 * `Content-Security-Policy` fejlecben megy (benne a `frame-ancestors 'self'` es a jelentes-cel, tehat a sertesek tovabbra is a naploba kerulnek), es
 * a Report-Only fejlec elmarad. Alapbol marad a jelento mod: az eles kirakat ezt Balazs kulon szavara kapja. A kapcsolot az `headers()` epitesi
 * idoben olvassa: a telepitesnek ugyanazt az erteket kell latnia (build-arg es futasi kornyezet).
 */
const ervenyesito = (env) => env.CSP_ERVENYESITES === "true"

/** Az `headers()` visszateresi erteke. */
function biztonsagiFejlecek(env = process.env) {
  return [
    {
      source: "/:path*",
      headers: [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        {
          key: "Permissions-Policy",
          value: `camera=(), microphone=(), geolocation=(self "${FOXPOST}")`,
        },
      ],
    },
    {
      source: `/(${ELONEZET_KIVETEL}.*)`,
      headers: [
        ...(ervenyesito(env)
          ? [{ key: "Content-Security-Policy", value: jelentoCsp(env) }]
          : [
              {
                key: "Content-Security-Policy",
                value: "frame-ancestors 'self'",
              },
              {
                key: "Content-Security-Policy-Report-Only",
                value: jelentoCsp(env),
              },
            ]),
        {
          key: "Reporting-Endpoints",
          value: `${CSP_JELENTES_NEV}="${CSP_JELENTES_UT}"`,
        },
      ],
    },
  ]
}

module.exports = { biztonsagiFejlecek, ELONEZET_KIVETEL }
