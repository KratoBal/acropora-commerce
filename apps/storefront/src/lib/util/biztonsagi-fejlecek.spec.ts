// @vitest-environment node
import { createRequire } from "node:module"
import { join } from "node:path"

import { afterEach, describe, expect, it, vi } from "vitest"

import { elonezetiUt } from "@lib/util/kezdolap-elonezet"
import { STRIPE_BETUK } from "@lib/util/stripe-megjelenes"

/*
  A KIRAKAT BIZTONSAGI FEJLECEI (commerce-audit-p0, B1, P0). MI PIROSIT: ha
  barmelyik fejlec kiesik a fo szabalybol; ha a HSTS ev alatt vagy preload-dal
  megy; ha a Permissions-Policy letiltja a Foxpost kereso helymeghatarozasat
  (az iframe `allow="geolocation"`-t ker); ha az ERVENYESITETT CSP tobbet kap a
  `frame-ancestors 'self'`-nel; ha az elonezeti utvonal (OS-iframe) is megkapna
  a `frame-ancestors 'self'`-et, es ures keret latszana az OS-ben; ha a
  `poweredByHeader` visszakapcsol; ha az `headers()` nem ezt a modult hivja.

  AMIT NEM MER: hogy egy bongeszo mit csinal vele (a CSP forrasait csak egy
  valodi oldalbetoltes mutatja), es hogy a Traefik/Coolify nem ir-e felul
  valamit. Az elso a jelento mod eppen erre valo.
*/
const GYOKER = join(__dirname, "..", "..", "..")
const betolt = createRequire(join(GYOKER, "package.json"))
const { pathToRegexp } = betolt("next/dist/compiled/path-to-regexp") as {
  pathToRegexp: (s: string) => RegExp
}
const modul = betolt("./biztonsagi-fejlecek") as {
  biztonsagiFejlecek: (env: Record<string, string | undefined>) => Rule[]
}

type Rule = { source: string; headers: { key: string; value: string }[] }

const ENV = {
  NEXT_PUBLIC_MEDUSA_BACKEND_URL: "https://commerce-stage.example.test",
}
const szabalyok = modul.biztonsagiFejlecek(ENV)

/** Egy utvonalra a Next szabalyai szerint ervenyes fejlecek (a kesobbi felulir). */
const fejlecek = (utvonal: string): Record<string, string> => {
  const ki: Record<string, string> = {}
  for (const szabaly of szabalyok)
    if (pathToRegexp(szabaly.source).test(utvonal))
      for (const { key, value } of szabaly.headers) ki[key] = value
  return ki
}

afterEach(() => vi.unstubAllEnvs())

const OLDALAK = [
  "/",
  "/hu",
  "/hu/termek/valami",
  "/hu/categories/a/b",
  "/hu/cart",
  "/hu/404",
  "/_next/static/x.js",
]

describe("a biztonsági fejlécek minden oldalon", () => {
  it.each(OLDALAK)("%s megkapja a négy alapfejlécet", (utvonal) => {
    const f = fejlecek(utvonal)
    expect(f["X-Content-Type-Options"]).toBe("nosniff")
    expect(f["Referrer-Policy"]).toBe("strict-origin-when-cross-origin")
    expect(f["Strict-Transport-Security"]).toBeDefined()
    expect(f["Permissions-Policy"]).toBeDefined()
  })

  it("a HSTS legalább egy év, aldomainekkel, preload nélkül", () => {
    const hsts = fejlecek("/hu")["Strict-Transport-Security"]!
    const kor = Number(/max-age=(\d+)/.exec(hsts)?.[1])
    expect(kor).toBeGreaterThanOrEqual(31536000)
    expect(hsts).toContain("includeSubDomains")
    expect(hsts).not.toMatch(/preload/i)
  })

  it("a kamera és a mikrofon tiltott, a Foxpost kereső helymeghatározása nem", () => {
    const pp = fejlecek("/hu")["Permissions-Policy"]!
    expect(pp).toContain("camera=()")
    expect(pp).toContain("microphone=()")
    // a foxpost-kereso iframe `allow="geolocation"`-t ker: `geolocation=()` megtorne
    expect(pp).not.toContain("geolocation=()")
    expect(pp).toContain('geolocation=(self "https://cdn.foxpost.hu")')
  })
})

describe("a CSP", () => {
  it("az érvényesített szabály csak a frame-ancestors 'self'", () => {
    expect(fejlecek("/hu/termek/valami")["Content-Security-Policy"]).toBe(
      "frame-ancestors 'self'",
    )
  })

  it("a teljes szabály csak jelentő módban megy, és nem enged eval-t", () => {
    const f = fejlecek("/hu/termek/valami")
    const jelento = f["Content-Security-Policy-Report-Only"]!
    expect(jelento).toBeDefined()
    expect(jelento).not.toContain("unsafe-eval")
    expect(jelento).toContain("object-src 'none'")
    expect(jelento).toContain("frame-ancestors 'self'")
    // a Stripe nelkul a kartyas fizetes jelentene mindent
    expect(jelento).toContain("https://js.stripe.com")
    // a leirasokba agyazott videok a nocookie domainrol, kattintasra toltodnek (dc8cabd2): a sima youtube.com nem forras
    expect(jelento).toMatch(
      /frame-src [^;]*https:\/\/www\.youtube-nocookie\.com/,
    )
    expect(jelento).not.toMatch(/frame-src [^;]*https:\/\/www\.youtube\.com/)
    // az A v2 nyitooldal YouTube-sora: a csatorna videoinak bemutato kepei az i.ytimg.com-rol jonnek (a kep-forrasban), mas YouTube-host nem
    expect(jelento).toMatch(/img-src [^;]*https:\/\/i\.ytimg\.com/)
    expect(jelento).not.toMatch(/(?:script|connect|frame)-src [^;]*ytimg/)
    // a hatter hosztja a kep- es a kapcsolat-forrasban
    expect(jelento).toMatch(
      /img-src [^;]*https:\/\/commerce-stage\.example\.test/,
    )
    expect(jelento).toMatch(
      /connect-src [^;]*https:\/\/commerce-stage\.example\.test/,
    )
  })

  /*
    A MEROKODOK HOSZTJAI CSAK AZONOSITOVAL (dc8cabd2): azonosito nelkul a kirakat semmit nem tolt be, tehat a szabalyban sem
    allhat rajuk forras. MI PIROSIT: a Google vagy a Meta hosztja azonosito nelkul is ott van; az Ads hosztjai csak GA4-gyel
    megjelennek; a pixel hosztjai Google-azonositoval; az iranyelvek kozt elcsusznak.
  */
  const jelentoCspEnv = (env: Record<string, string>) =>
    modul
      .biztonsagiFejlecek({
        NEXT_PUBLIC_MEDUSA_BACKEND_URL: "https://commerce-stage.example.test",
        ...env,
      })
      .flatMap((s) => s.headers)
      .find((h) => h.key === "Content-Security-Policy-Report-Only")!.value
  const irany = (csp: string, nev: string) =>
    csp.split("; ").find((r) => r.startsWith(`${nev} `)) ?? ""

  /*
    A STRIPE BETU-STILUSLAPJA A KAPCSOLAT-FORRASBAN (2026-11-23): a fizetesi mezo megjeleneseben nevezett betu stiluslapjat (STRIPE_BETUK)
    a Stripe a lapon at kerdezi le, es azt a connect-src-nek kell engednie. MI PIROSIT: a stiluslap hosztja kiesik a connect-src-bol, vagy
    a betu forrasa mashova koltozik, es a szabaly nem koveti.
  */
  it("a Stripe fizetesi mezo betu-stiluslapjanak hosztja a connect-src-ben van", () => {
    const csp = jelentoCspEnv({})
    for (const betu of STRIPE_BETUK)
      expect(irany(csp, "connect-src")).toContain(new URL(betu.cssSrc).origin)
  })

  /*
    AZ OS KEP-ORIGINJE AZ img-src-BEN (cac48419 "Friss a boltbol", acrobot 75726): a fresh_posts kepeit az OS a sajat cikk-kepuzletebol szolgalja ki, az ervenyesitett CSP
    nelkule blokkolna. MI PIROSIT: ha a beallitott origin nem jut az img-src-be (az ervenyesitett fejlecben sem); ha mas iranyelvbe (script, connect, frame) is bekerul; ha a
    beallitas nelkul valami megjelenik; ha egy nem-https, utvonalas, jokeres, jelszavas vagy tobb hostos ertek forras lesz (egy elgepeles tagabbra nyitna, mint kell).
  */
  describe("az OS kep-origin", () => {
    const OS = "https://api-staging.example.test"
    it("a beallitott https origin az img-src-ben van, mas iranyelvben nem", () => {
      const csp = jelentoCspEnv({ ACROPORA_OS_KEP_ORIGIN: OS })
      expect(irany(csp, "img-src")).toContain(OS)
      for (const nev of [
        "script-src",
        "connect-src",
        "frame-src",
        "style-src",
        "font-src",
        "default-src",
      ])
        expect(irany(csp, nev)).not.toContain(OS)
    })

    it("az ervenyesitett fejlecben is ott van", () => {
      const fejlecek = modul.biztonsagiFejlecek({
        NEXT_PUBLIC_MEDUSA_BACKEND_URL: "https://commerce-stage.example.test",
        ACROPORA_OS_KEP_ORIGIN: OS,
        CSP_ERVENYESITES: "true",
      })
      const ervenyesitett = fejlecek
        .flatMap((s) => s.headers)
        .find(
          (h) =>
            h.key === "Content-Security-Policy" && h.value.includes("img-src"),
        )!.value
      expect(irany(ervenyesitett, "img-src")).toContain(OS)
    })

    it("beallitas nelkul nincs forras", () => {
      const csp = jelentoCspEnv({})
      expect(irany(csp, "img-src")).not.toContain("example.test/api")
      expect(irany(csp, "img-src")).not.toContain("api-staging")
    })

    it("egy portos origin rendben van, a tobbi alak nem lesz forras", () => {
      expect(
        irany(
          jelentoCspEnv({
            ACROPORA_OS_KEP_ORIGIN: "https://os.example.test:8443/",
          }),
          "img-src",
        ),
      ).toContain("https://os.example.test:8443")
      for (const rossz of [
        "http://api-staging.example.test",
        "https://api-staging.example.test/public/article-images",
        "https://*.example.test",
        "https://user:pw@api-staging.example.test",
        "https://a.example.test https://b.example.test",
        "api-staging.example.test",
        "nem cim",
        "   ",
      ]) {
        const img = irany(
          jelentoCspEnv({ ACROPORA_OS_KEP_ORIGIN: rossz }),
          "img-src",
        )
        expect(img, rossz).not.toContain("example.test/public")
        expect(img, rossz).not.toMatch(
          /api-staging|a\.example|b\.example|\*\.example|user:pw/,
        )
        expect(img, rossz).not.toContain("http://api")
      }
    })
  })

  it("azonosito nelkul nincs Google- vagy Meta-forras", () => {
    const csp = jelentoCspEnv({})
    for (const host of [
      "googletagmanager",
      "google-analytics",
      "doubleclick",
      "googleadservices",
      "facebook",
    ])
      expect(csp, host).not.toContain(host)
  })

  it("a GA4 azonositoval a Google script- es kapcsolat-forrasa jelenik meg, az Ads es a Meta hosztja nem", () => {
    const csp = jelentoCspEnv({ NEXT_PUBLIC_GA_MEASUREMENT_ID: "G-ABCDE12345" })
    expect(irany(csp, "script-src")).toContain(
      "https://www.googletagmanager.com",
    )
    expect(irany(csp, "connect-src")).toContain(
      "https://*.google-analytics.com",
    )
    expect(csp).not.toContain("googleadservices")
    expect(csp).not.toContain("doubleclick")
    expect(csp).not.toContain("facebook")
  })

  it("az Ads azonositoval az Ads hosztjai, a Meta azonositoval a Meta hosztjai jelennek meg, a megfelelo iranyelvben", () => {
    const ads = jelentoCspEnv({ NEXT_PUBLIC_GOOGLE_ADS_ID: "AW-123456789" })
    expect(irany(ads, "connect-src")).toContain(
      "https://www.googleadservices.com",
    )
    expect(irany(ads, "img-src")).toContain(
      "https://googleads.g.doubleclick.net",
    )
    expect(ads).not.toContain("facebook")
    const meta = jelentoCspEnv({
      NEXT_PUBLIC_META_PIXEL_ID: "1234567890123456",
    })
    expect(irany(meta, "script-src")).toContain("https://connect.facebook.net")
    expect(irany(meta, "img-src")).toContain("https://www.facebook.com")
    expect(meta).not.toContain("googletagmanager")
  })

  it("üres vagy szóközös azonosító nem számít beállítottnak", () => {
    expect(
      jelentoCspEnv({
        NEXT_PUBLIC_GA_MEASUREMENT_ID: "  ",
        NEXT_PUBLIC_META_PIXEL_ID: "",
      }),
    ).not.toMatch(/googletagmanager|facebook/)
  })

  it("érvénytelen háttércímből nem lesz forrás (nem 'undefined')", () => {
    const jelento = modul
      .biztonsagiFejlecek({ NEXT_PUBLIC_MEDUSA_BACKEND_URL: "nem cim" })
      .flatMap((s) => s.headers)
      .find((h) => h.key === "Content-Security-Policy-Report-Only")!.value
    expect(jelento).not.toContain("undefined")
    expect(jelento).not.toContain("nem cim")
  })
})

/*
  A GLS CSOMAGPONT-KERESO ES AZ ERVENYESITO MOD (B1 elokeszites, 2026-12-16). A jelento mod valodi bongeszon a GLS csomagpont-keresot sertesnek mutatta (script-,
  connect-, font-src: map.gls-hungary.com; img-src: az OpenStreetMap csempei): ervenyesitve megtorne a pont-valasztast. MI PIROSIT: ha a GLS hoszt
  vagy az OSM csempe kiesik egy iranyelvbol; ha a hoszt tul szeles (`*`, vagy egy mas GLS aldomain); ha az ervenyesito mod alapbol bekapcsol; ha
  bekapcsol a `true`-tol eltero ertekre; ha bekapcsolva elmarad a jelentes-cel vagy a `frame-ancestors`, vagy a Report-Only fejlec is megmarad.
*/
describe("a GLS csomagpont-kereso a szabályban", () => {
  const csp = () =>
    szabalyok
      .flatMap((s) => s.headers)
      .find((h) => h.key === "Content-Security-Policy-Report-Only")!.value
  const sor = (nev: string) =>
    csp()
      .split("; ")
      .find((r) => r.startsWith(`${nev} `)) ?? ""

  it("a szkript, a kapcsolat, a betu es a kep forrasai kozott van, pontosan egy hoszttal", () => {
    for (const irany of ["script-src", "connect-src", "font-src", "img-src"])
      expect(sor(irany), irany).toContain("https://map.gls-hungary.com")
    expect(sor("img-src")).toContain("https://*.tile.openstreetmap.org")
    expect(csp()).not.toMatch(
      /\*\.gls|gls-hungary\.com\/\*|https:\/\/\*(?:\s|;|$)/,
    )
    // az OSM csempe csak a kep-forrasban, a szkriptben nem
    expect(sor("script-src")).not.toContain("openstreetmap")
  })
})

describe("az érvényesítő mód (CSP_ERVENYESITES)", () => {
  const csoport = (env: Record<string, string | undefined>) =>
    modul
      .biztonsagiFejlecek({ ...ENV, ...env })
      .find((g) => g.headers.some((h) => h.key === "Reporting-Endpoints"))!
  const ertek = (g: Rule, kulcs: string) =>
    g.headers.find((h) => h.key === kulcs)?.value

  it("alapból jelentő mód: a teljes szabály Report-Only, az érvényesített csak a frame-ancestors", () => {
    const g = csoport({})
    expect(ertek(g, "Content-Security-Policy")).toBe("frame-ancestors 'self'")
    expect(ertek(g, "Content-Security-Policy-Report-Only")).toContain(
      "default-src 'self'",
    )
  })

  it.each(["1", "TRUE", "yes", "", " true", "false"])(
    "a %j érték nem kapcsolja be",
    (v) => {
      const g = csoport({ CSP_ERVENYESITES: v })
      expect(ertek(g, "Content-Security-Policy")).toBe("frame-ancestors 'self'")
      expect(ertek(g, "Content-Security-Policy-Report-Only")).toBeDefined()
    },
  )

  it("a pontos true: a teljes szabály érvényesít, jelentés-céllal és frame-ancestors-szel, Report-Only nélkül", () => {
    const g = csoport({ CSP_ERVENYESITES: "true" })
    const teljes = ertek(g, "Content-Security-Policy")!
    expect(teljes).toContain("default-src 'self'")
    expect(teljes).toContain("frame-ancestors 'self'")
    expect(teljes).toContain("report-uri /api/csp-jelentes")
    expect(teljes).toContain("https://map.gls-hungary.com")
    expect(teljes).not.toContain("unsafe-eval")
    expect(ertek(g, "Content-Security-Policy-Report-Only")).toBeUndefined()
    // a jelentes-vegpont fejlece marad
    expect(ertek(g, "Reporting-Endpoints")).toBe(
      'csp-vegpont="/api/csp-jelentes"',
    )
  })

  it("az előnézeti útvonal (OS iframe) érvényesítő módban sem kap CSP-t a szabálytól", () => {
    const szabalyokE = modul.biztonsagiFejlecek({
      ...ENV,
      CSP_ERVENYESITES: "true",
    })
    for (const g of szabalyokE)
      if (pathToRegexp(g.source).test("/hu/kezdolap-elonezet"))
        expect(g.headers.map((h) => h.key)).not.toContain(
          "Content-Security-Policy",
        )
  })
})

describe("az előnézeti útvonal (OS iframe)", () => {
  const ELONEZETEK = [
    "/hu/kezdolap-elonezet",
    "/en/kezdolap-elonezet/",
    "/HU/kezdolap-elonezet",
  ]

  it("a middleware előnézeti útjai pontosan azok, amelyek kimaradnak a frame-ancestors 'self'-ből", () => {
    for (const ut of ELONEZETEK) {
      // ismert pozitiv kontroll: a middleware is elonezetnek tekinti
      expect(elonezetiUt(ut), ut).toBe(true)
      const f = fejlecek(ut)
      // az alapfejlecek megvannak, a CSP-t a middleware adja (az OS cimevel)
      expect(f["X-Content-Type-Options"], ut).toBe("nosniff")
      expect(f["Content-Security-Policy"], ut).toBeUndefined()
      expect(f["Content-Security-Policy-Report-Only"], ut).toBeUndefined()
    }
  })

  it("a kivétel nem szivárog: a hasonló útvonalak megkapják a CSP-t", () => {
    for (const ut of [
      "/hu/kezdolap-elonezet/x",
      "/hu/kezdolap",
      "/hu/x/kezdolap-elonezet",
      "/kezdolap-elonezet",
    ]) {
      expect(fejlecek(ut)["Content-Security-Policy"], ut).toBe(
        "frame-ancestors 'self'",
      )
    }
  })

  it("egyetlen szabály sem tesz X-Frame-Optionst", () => {
    const kulcsok = szabalyok.flatMap((s) => s.headers.map((h) => h.key))
    expect(kulcsok).not.toContain("X-Frame-Options")
  })
})

describe("a next.config", () => {
  it("nincs X-Powered-By, és a headers() ezt a modult hívja", async () => {
    for (const [k, v] of Object.entries({
      ...ENV,
      NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY: "pk_helyi_proba_nem_valodi",
      MEDUSA_CLOUD_S3_HOSTNAME: "",
      MEDUSA_CLOUD_S3_PATHNAME: "",
    }))
      vi.stubEnv(k, v)
    const ut = betolt.resolve("./next.config.js")
    delete betolt.cache[ut]
    delete betolt.cache[betolt.resolve("./check-env-variables")]
    const konfig = betolt(ut) as {
      poweredByHeader?: boolean
      headers: () => Promise<Rule[]>
    }
    expect(konfig.poweredByHeader).toBe(false)
    expect(await konfig.headers()).toEqual(
      modul.biztonsagiFejlecek(process.env),
    )
  })

  /**
   * A REPORT-ONLY CSP-NEK VAN JELENTESI CELJA (barracuda eles elotti lista 4.2). MI PIROSIT: ha a `report-uri` vagy a `report-to` kikerul (a sertesek megint csak a vevo konzoljaban latszanak);
   * ha a `report-to` neve nem egyezik a `Reporting-Endpoints` fejleccel; ha a cel nem a kirakat sajat utja; ha a jelentes cel az ervenyesitett (frame-ancestors) szabalyba is bekerul.
   */
  it("a Report-Only CSP a kirakat sajat vegpontjara jelent: report-uri, report-to es a Reporting-Endpoints fejlec egyezik", () => {
    const csoport = szabalyok.find((g) =>
      g.headers.some((h) => h.key === "Content-Security-Policy-Report-Only"),
    )!
    const jelento = csoport.headers.find(
      (h) => h.key === "Content-Security-Policy-Report-Only",
    )!.value
    const veg = csoport.headers.find(
      (h) => h.key === "Reporting-Endpoints",
    )!.value
    expect(jelento).toContain("report-uri /api/csp-jelentes")
    const nev = /report-to ([a-z-]+)/.exec(jelento)![1]
    expect(veg).toBe(`${nev}="/api/csp-jelentes"`)
    const kikenyszeritett = csoport.headers.find(
      (h) => h.key === "Content-Security-Policy",
    )!.value
    expect(kikenyszeritett).toBe("frame-ancestors 'self'")
  })
})
