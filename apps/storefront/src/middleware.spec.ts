// @vitest-environment node
import { readdirSync } from "node:fs"
import { join } from "node:path"
import { NextRequest } from "next/server"
import { afterEach, describe, expect, it, vi } from "vitest"

import { config } from "./middleware"

/**
 * A MIDDLEWARE VALODI VALASZA (FE-6, barracuda atvetele, #518).
 *
 * A tiszta fuggveny tesztje (`orszag-atiranyitas.spec.ts`) nem latja, mit ad at
 * a middleware: ha valaki itt visszairna a 307-et, vagy rossz szamot adna at,
 * az a spec zold maradna. Ez a spec a middleware-t futtatja egy kifigurazott
 * regio-lekeressel, es a valasz statuszat es `Location`-jet nezi.
 *
 * MI PIROSIT: egy orszagnal az ismert lap nem 301 (vagy elveszti a query
 * stringet); egy rossz orszagkodu ut 301-et kap; a `_next/data` atiranyitodik.
 */
const BACKEND = "http://medusa.test"

function regiok(orszagok: string[]) {
  return {
    regions: [
      {
        id: "reg_1",
        countries: orszagok.map((iso_2) => ({ iso_2 })),
      },
    ],
  }
}

async function futtat(ut: string, orszagok: string[] = ["hu"]) {
  vi.resetModules()
  vi.stubEnv("NEXT_PUBLIC_MEDUSA_BACKEND_URL", BACKEND)
  vi.stubEnv("NEXT_PUBLIC_DEFAULT_REGION", "hu")
  // a régi címek listája nélkül (PR 7c): a CI-ben a kulcs be van állítva, és
  // akkor a lista lekérése is ezt a csonkot hívná (a #534 első CI-pirosa)
  vi.stubEnv("NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY", "")
  const lekeres = vi.fn(async () => Response.json(regiok(orszagok)))
  vi.stubGlobal("fetch", lekeres)
  const { middleware } = await import("./middleware")
  const valasz = await middleware(new NextRequest(`https://bolt.test${ut}`))
  return { valasz, lekeres }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("a middleware átirányítása", () => {
  it("egy ország, ismert lap: 301 az országos címre, a query stringgel", async () => {
    const { valasz, lekeres } = await futtat("/termek/hanna?v_id=1")
    expect(lekeres).toHaveBeenCalledOnce()
    expect(valasz.status).toBe(301)
    expect(valasz.headers.get("location")).toBe(
      "https://bolt.test/hu/termek/hanna?v_id=1",
    )
  })

  it("egy ország, a gyökér: 301 a /hu-ra", async () => {
    const { valasz } = await futtat("/")
    expect(valasz.status).toBe(301)
    expect(valasz.headers.get("location")).toBe("https://bolt.test/hu")
  })

  it("ismeretlen országkód: nem 301 (307), mert a cél nem létező lap", async () => {
    const { valasz } = await futtat("/de/termek")
    expect(valasz.status).toBe(307)
    expect(valasz.headers.get("location")).toBe(
      "https://bolt.test/hu/de/termek",
    )
  })

  it("több ország: 307 az ismert lapra is", async () => {
    const { valasz } = await futtat("/termek/hanna", ["hu", "at"])
    expect(valasz.status).toBe(307)
  })

  it("országkóddal kezdődő út: nincs átirányítás", async () => {
    const { valasz } = await futtat("/hu/termek/hanna")
    expect(valasz.headers.get("location")).toBeNull()
    expect(valasz.headers.get("x-middleware-next")).toBe("1")
  })

  /*
   * AZ ANGOL NYELV AZ ELSO SZEGMENSBEN (`en-hu`, Balazs 2026-11-01): a nyelv-orszag szegmens
   * ugyanaz az orszag, tehat NEM iranyitodik at, es a regio-terkep `hu`-t keres, nem `en-hu`-t.
   * MI PIROSIT: az `en-hu` utat a middleware `/hu/en-hu/...`-ra iranyitja (a regio-terkep nem
   * ismeri az `en-hu`-t); egy ismeretlen nyelv (`de-hu`) atmegy; az ismeretlen orszag angolul
   * (`en-de`) nem az alap orszagra iranyit.
   */
  it("az en-hu út nyelv-ország szegmens: nincs átirányítás, a régió a hu", async () => {
    for (const ut of [
      "/en-hu",
      "/en-hu/",
      "/en-hu/termek/hanna",
      "/EN-HU/categories/korallok",
    ]) {
      const { valasz } = await futtat(ut)
      expect(valasz.headers.get("location"), ut).toBeNull()
      expect(valasz.headers.get("x-middleware-next"), ut).toBe("1")
    }
  })

  it("az angol út noindex fejlécet kap, a magyar nem (a bolt fele lefordult angol lapja nem kerülhet az indexbe)", async () => {
    for (const ut of [
      "/en-hu",
      "/en-hu/termek/hanna",
      "/en-hu/categories/korallok?page=2",
    ]) {
      const { valasz } = await futtat(ut)
      expect(valasz.headers.get("x-robots-tag"), ut).toBe("noindex")
    }
    for (const ut of ["/hu", "/hu/termek/hanna", "/hu/categories/korallok"]) {
      const { valasz } = await futtat(ut)
      expect(valasz.headers.get("x-robots-tag"), ut).toBeNull()
    }
  })

  it("az en-<ismeretlen ország> és az ismeretlen nyelv nem szegmens: ugyanaz, mint az ismeretlen országkód", async () => {
    for (const ut of ["/en-de/termek", "/de-hu/termek", "/hu-hu/termek"]) {
      const { valasz } = await futtat(ut)
      expect(valasz.status, ut).toBe(307)
      expect(valasz.headers.get("location"), ut).toBe(
        `https://bolt.test/hu${ut}`,
      )
    }
  })

  it("több országnál az en-at is az at országa (nincs átirányítás)", async () => {
    const { valasz } = await futtat("/en-at/termek/hanna", ["hu", "at"])
    expect(valasz.headers.get("location")).toBeNull()
    expect(valasz.headers.get("x-middleware-next")).toBe("1")
  })

  /*
   * A matcher ezt nem tudja kizarni (a Next minden matcher ele `_next/data`
   * elotagot tesz, es a `nextUrl.pathname`-bol levagja), tehat a middleware
   * MEGKAPJA. Itt az all, hogy nem iranyitja at, es a regiokat sem kerdezi.
   * A `/termek/...` alak a legkozelebbi tevesztes: levagva ismert lap, es
   * 301-et kapna.
   */
  it("a _next/data: a middleware nem irányítja át", async () => {
    const { valasz, lekeres } = await futtat("/_next/data/b1/termek/hanna.json")
    expect(valasz.headers.get("location")).toBeNull()
    expect(valasz.headers.get("x-middleware-next")).toBe("1")
    expect(lekeres).not.toHaveBeenCalled()
  })
})

/**
 * A MIDDLEWARE ATIRANYITASA ES A STATIKUS FAJLOK.
 *
 * A middleware minden utat, amit a `matcher` lefed, orszagkodos utra iranyit.
 * Egy `public/` alatti fajl csak akkor jut el a vevohoz, ha az utja a kizart
 * ELOTAGOK egyikevel kezdodik (`images`, `assets`, ...): a `.png` vegzodes
 * nem eleg. Merve a teszt kirakaton 2026-09-29: egy `/<mappa>/...png` 307-tel
 * a `/hu/<mappa>/...` utra ment, es ott 404 lett.
 *
 * MI PIROSIT: ha egy `images` alatti statikus fajl utja a middleware ala esik.
 */
const lefedi = (ut: string) =>
  config.matcher.some((minta) => new RegExp(`^${minta}$`).test(ut))

describe("a middleware és a statikus fájlok", () => {
  it("egy images alatti kép útja nem esik az átirányítás alá", () => {
    expect(lefedi("/images/kartyak.png")).toBe(false)
  })

  /**
   * MINDEN `public/` ALATTI MAPPA UTJA KIZART. Mert 2026-12-21: a `public/wallet/` (a Wallet-jelvenyek, #1082) nem volt kizart elotag, igy
   * a Google jelveny `/wallet/...svg` utja 307-tel a `/hu/wallet/...` utra ment, ott 404, es a Fiokom oldalon eltort kep jelent meg (helyi
   * futtatassal merve; a teszt kirakaton a szakasz Wallet-kibocsato nelkul ures, ezert addig nem latszott). MI PIROSIT: ha valaki uj mappat
   * tesz a `public/` ala, es nem viszi `images` ala, vagy nem veszi fel a matcherbe.
   */
  it("a public alatti mappák egyike sem esik az átirányítás alá", () => {
    const mappak = readdirSync(join(__dirname, "../public"), {
      withFileTypes: true,
    })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
    expect(mappak.length).toBeGreaterThan(0)
    for (const mappa of mappak)
      expect(lefedi(`/${mappa}/pelda.svg`), mappa).toBe(false)
  })

  /* A GYOKER-FAJLOK IS (barracuda, #1178): egy kozvetlenul a `public/` gyokerebe tett fajl (`/valami.svg`) ugyanigy a matcher ala esne. */
  it("a public gyökerében álló fájlok útja sem esik az átirányítás alá", () => {
    const fajlok = readdirSync(join(__dirname, "../public"), {
      withFileTypes: true,
    })
      .filter((e) => e.isFile())
      .map((e) => e.name)
    expect(fajlok.length).toBeGreaterThan(0)
    for (const fajl of fajlok) expect(lefedi(`/${fajl}`), fajl).toBe(false)
  })

  it("a minta tényleg átirányít egy oldalt és egy előtag nélküli képet (a mérés kontrollja)", () => {
    expect(lefedi("/checkout")).toBe(true)
    expect(lefedi("/kepek/kartyak.png")).toBe(true)
  })
})

describe("a régi címek 301-e (SEO P0 PR 7c)", () => {
  async function futtatListaval(
    ut: string,
    redirects: unknown = { redirects: [["/pumpa", "/hu/termek/p", 301]] },
  ) {
    vi.resetModules()
    vi.stubEnv("NEXT_PUBLIC_MEDUSA_BACKEND_URL", BACKEND)
    vi.stubEnv("NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY", "pk_teszt")
    vi.stubEnv("NEXT_PUBLIC_DEFAULT_REGION", "hu")
    const lekeres = vi.fn(async (url: string | URL) =>
      String(url).endsWith("/store/redirects")
        ? redirects instanceof Response
          ? redirects
          : Response.json(redirects)
        : Response.json(regiok(["hu"])),
    )
    vi.stubGlobal("fetch", lekeres)
    const { middleware } = await import("./middleware")
    return middleware(new NextRequest(`https://bolt.test${ut}`))
  }

  it("a régi cím egyetlen 301-gyel a célra, az országkód előtt, a query-vel", async () => {
    const valasz = await futtatListaval("/Pumpa/?utm_source=x")
    expect(valasz.status).toBe(301)
    expect(valasz.headers.get("location")).toBe(
      "https://bolt.test/hu/termek/p?utm_source=x",
    )
    expect(valasz.headers.get("cache-control")).toBe("public, max-age=86400")
  })

  it("a nem ASCII cél a Location fejlécben percent-kódolva, egyszer (barracuda, #533)", async () => {
    const valasz = await futtatListaval("/Regi", {
      redirects: [["/regi", "/hu/termek/száraz", 301]],
    })
    expect(valasz.headers.get("location")).toBe(
      "https://bolt.test/hu/termek/sz%C3%A1raz",
    )
  })

  it("idegen origin-re nem irányít, akkor sem, ha a lista ilyet ad (#534 3.)", async () => {
    const valasz = await futtatListaval("/Regi", {
      redirects: [["/regi", "//idegen.hu/x", 301]],
    })
    expect(valasz.headers.get("location")).toBe("https://bolt.test/hu/Regi")
  })

  it("a megszűnt régi cím: 410 egy lappal, átirányítás nélkül, az országkód előtt", async () => {
    const valasz = await futtatListaval("/SLW-10", {
      redirects: [["/slw-10", "/SLW-10", 410]],
    })
    expect(valasz.status).toBe(410)
    expect(valasz.headers.get("location")).toBeNull()
    expect(valasz.headers.get("content-type")).toBe("text/html; charset=utf-8")
    expect(valasz.headers.get("cache-control")).toBe("public, max-age=86400")
    expect(await valasz.text()).toContain('<a href="/hu">')
  })

  it("ismeretlen út: a mai viselkedés (országkód-átirányítás)", async () => {
    const valasz = await futtatListaval("/termek/hanna")
    expect(valasz.headers.get("location")).toBe(
      "https://bolt.test/hu/termek/hanna",
    )
  })

  it("ha a lista nem töltődik be, nincs átirányítás a régi címre", async () => {
    const valasz = await futtatListaval(
      "/Pumpa",
      new Response("x", { status: 503 }),
    )
    // a régi cím a mai úton megy (országkód, 307), nem a lista célja felé
    expect(valasz.status).toBe(307)
    expect(valasz.headers.get("location")).toBe("https://bolt.test/hu/Pumpa")
  })
})

/*
  A KEZDOLAP ELO ELONEZETE (protokoll v1). MI PIROSIT: ha az utvonal
  bekapcsolas nelkul elerheto (404 kell); ha bekapcsolva nem kap
  `frame-ancestors`-t az OS cimere, `noindex`-et es gyorsitotar-tilalmat; ha a
  fejlec joker marad hibas cimnel; ha MAS utvonal (a kezdolap maga) megkapja a
  fejleceket.
*/
describe("a kezdőlap-előnézet útja", () => {
  it("bekapcsolás nélkül 404, kérés nélkül sem kerül a fejléc máshova", async () => {
    vi.stubEnv("HOMEPAGE_PREVIEW_ENABLED", "")
    const { valasz } = await futtat("/hu/kezdolap-elonezet")
    expect(valasz.status).toBe(404)
  })

  it("bekapcsolva: egyetlen OS-cím a frame-ancestors-ban, noindex, nincs gyorsítótár", async () => {
    vi.stubEnv("HOMEPAGE_PREVIEW_ENABLED", "true")
    vi.stubEnv("ACROPORA_OS_ORIGIN", "https://os-teszt.acropora.hu")
    const { valasz } = await futtat("/hu/kezdolap-elonezet")
    expect(valasz.status).toBe(200)
    expect(valasz.headers.get("content-security-policy")).toBe(
      "frame-ancestors https://os-teszt.acropora.hu",
    )
    expect(valasz.headers.get("x-robots-tag")).toContain("noindex")
    expect(valasz.headers.get("cache-control")).toBe("private, no-store")
  })

  it("hibás OS-cím: senki nem keretezheti", async () => {
    vi.stubEnv("HOMEPAGE_PREVIEW_ENABLED", "true")
    vi.stubEnv("ACROPORA_OS_ORIGIN", "*")
    const { valasz } = await futtat("/hu/kezdolap-elonezet")
    expect(valasz.headers.get("content-security-policy")).toBe(
      "frame-ancestors 'none'",
    )
  })

  it("a kezdőlap maga nem kap előnézeti fejlécet", async () => {
    vi.stubEnv("HOMEPAGE_PREVIEW_ENABLED", "true")
    vi.stubEnv("ACROPORA_OS_ORIGIN", "https://os-teszt.acropora.hu")
    const { valasz } = await futtat("/hu")
    expect(valasz.headers.get("content-security-policy")).toBeNull()
    expect(valasz.headers.get("x-robots-tag")).toBeNull()
  })
})

/*
  AZ A V2 ATKAPCSOLAS (acrobot 71576, Balazs: "atkapcsolaskor az A oldalak a MOSTANI cimekre kerulnek, az /uj-* 301-gyel a veglegesre mutat, nem 404"). Egy kapcsolo
  (`ACROPORA_A2_AKTIV=true`), nem utvonal-atnevezes. MI PIROSIT: ha kikapcsolva barmi atiranyitodna vagy atiratodna (a regi lapok valtozatlanok); ha az elonezeti cim
  kikapcsolva nem kapna noindex fejlecet (a ki nem kapcsolt elonezet bekerulne az indexbe); ha bekapcsolva a vegleges cim nem az A lapot adna a cim megtartasaval
  (rewrite, nem redirect), a query-vel; ha az elonezeti cim bekapcsolva nem 301 (hanem 307/308/404/200) lenne a veglegesre, a query-vel; ha mas lap (kategoria, kosar)
  rewrite-ot kapna; ha az angol `en-hu` szegmens kiesne; ha a 301 fejlece gyorsitotarazhatatlan lenne.
*/
describe("az A v2 átkapcsolás a middleware-ben", () => {
  const rewrite = (valasz: Response) =>
    valasz.headers.get("x-middleware-rewrite")

  it("kikapcsolva a végleges címek változatlanok, az előnézeti cím noindex, nincs átirányítás", async () => {
    vi.stubEnv("ACROPORA_A2_AKTIV", "")
    for (const ut of ["/hu", "/hu/termek/x?v_id=1", "/hu/kategoria/y"]) {
      const { valasz } = await futtat(ut)
      expect(valasz.status).toBe(200)
      expect(rewrite(valasz)).toBeNull()
      expect(valasz.headers.get("x-robots-tag")).toBeNull()
    }
    for (const ut of ["/hu/uj-kezdolap", "/hu/uj-termek/x"]) {
      const { valasz } = await futtat(ut)
      expect(valasz.status).toBe(200)
      expect(rewrite(valasz)).toBeNull()
      expect(valasz.headers.get("x-robots-tag")).toBe("noindex, nofollow")
    }
  })

  it("bekapcsolva a végleges cím az A lapot adja, a cím marad, a query megvan", async () => {
    vi.stubEnv("ACROPORA_A2_AKTIV", "true")
    const termek = await futtat("/hu/termek/x?v_id=1")
    expect(termek.valasz.status).toBe(200)
    expect(rewrite(termek.valasz)).toBe(
      "https://bolt.test/hu/uj-termek/x?v_id=1",
    )
    const kezdolap = await futtat("/hu")
    expect(rewrite(kezdolap.valasz)).toBe("https://bolt.test/hu/uj-kezdolap")
    const angol = await futtat("/en-hu/termek/x", ["hu"])
    expect(rewrite(angol.valasz)).toBe("https://bolt.test/en-hu/uj-termek/x")
  })

  it("bekapcsolva az előnézeti cím 301 a végleges címre, a query-vel, gyorsítótárazhatóan, és nincs noindex-fejléc rajta", async () => {
    vi.stubEnv("ACROPORA_A2_AKTIV", "true")
    const termek = await futtat("/hu/uj-termek/x?v_id=1")
    expect(termek.valasz.status).toBe(301)
    expect(termek.valasz.headers.get("location")).toBe(
      "https://bolt.test/hu/termek/x?v_id=1",
    )
    expect(termek.valasz.headers.get("cache-control")).toContain("max-age")
    const kezdolap = await futtat("/hu/uj-kezdolap")
    expect(kezdolap.valasz.status).toBe(301)
    expect(kezdolap.valasz.headers.get("location")).toBe("https://bolt.test/hu")
    expect(kezdolap.valasz.headers.get("x-robots-tag")).toBeNull()
  })

  it("bekapcsolva sem kap rewrite-ot más lap", async () => {
    vi.stubEnv("ACROPORA_A2_AKTIV", "true")
    for (const ut of [
      "/hu/kategoria/y",
      "/hu/cart",
      "/hu/termek",
      "/hu/termek/x/y",
    ]) {
      const { valasz } = await futtat(ut)
      expect(rewrite(valasz)).toBeNull()
    }
  })

  it("csak a pontos `true` kapcsol (az `1` kikapcsolt marad)", async () => {
    vi.stubEnv("ACROPORA_A2_AKTIV", "1")
    const { valasz } = await futtat("/hu/termek/x")
    expect(rewrite(valasz)).toBeNull()
  })
})

/*
  A KIRAKAT JELSZAVAS VEDELME A MIDDLEWARE VALASZABAN (atallasi terv E5). MI PIROSIT: bekapcsolva jelszo nelkul nem 401 (vagy nincs
  WWW-Authenticate), rossz beallitassal nem 503; a jo jelszoval nem a szokasos valasz jon, vagy hianyzik a noindex; kikapcsolva
  barmi megvaltozik.
*/
describe("a kirakat jelszavas vedelme a middleware-ben", () => {
  const vedett = async (
    ut: string,
    authorization?: string,
    hozzaferes = "belso:hosszu-jelszo-42",
  ) => {
    vi.resetModules()
    vi.stubEnv("NEXT_PUBLIC_MEDUSA_BACKEND_URL", BACKEND)
    vi.stubEnv("NEXT_PUBLIC_DEFAULT_REGION", "hu")
    vi.stubEnv("NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY", "")
    vi.stubEnv("KIRAKAT_VEDELEM", "jelszo")
    vi.stubEnv("KIRAKAT_VEDELEM_HOZZAFERES", hozzaferes)
    const lekeres = vi.fn(async () => Response.json(regiok(["hu"])))
    vi.stubGlobal("fetch", lekeres)
    const { middleware } = await import("./middleware")
    const valasz = await middleware(
      new NextRequest(
        `https://bolt.test${ut}`,
        authorization ? { headers: { authorization } } : undefined,
      ),
    )
    return { valasz, lekeres }
  }

  it("jelszo nelkul 401, Basic keressel, noindex, es a regio-lekeres sem fut", async () => {
    const { valasz, lekeres } = await vedett("/hu/termek/hanna")
    expect(valasz.status).toBe(401)
    expect(valasz.headers.get("www-authenticate")).toMatch(
      /^Basic realm="Acropora"/,
    )
    expect(valasz.headers.get("x-robots-tag")).toBe("noindex, nofollow")
    expect(lekeres).not.toHaveBeenCalled()
  })

  it("rossz jelszoval is 401", async () => {
    const { valasz } = await vedett(
      "/hu",
      `Basic ${btoa("belso:rossz-jelszo-0000")}`,
    )
    expect(valasz.status).toBe(401)
  })

  it("a jo jelszoval a szokasos valasz jon (itt a 301 az orszagos cimre), noindex es no-store fejleccel", async () => {
    const { valasz } = await vedett(
      "/termek/hanna",
      `Basic ${btoa("belso:hosszu-jelszo-42")}`,
    )
    expect(valasz.status).toBe(301)
    expect(valasz.headers.get("location")).toBe(
      "https://bolt.test/hu/termek/hanna",
    )
    expect(valasz.headers.get("x-robots-tag")).toBe("noindex, nofollow")
    expect(valasz.headers.get("cache-control")).toBe("private, no-store")
  })

  it("bekapcsolt vedelem gyenge hozzaferessel: 503, senki nem jut be", async () => {
    const { valasz } = await vedett(
      "/hu",
      `Basic ${btoa("belso:rovid")}`,
      "belso:rovid",
    )
    expect(valasz.status).toBe(503)
    expect(valasz.headers.get("www-authenticate")).toBeNull()
  })

  it("kikapcsolva a valasz ugyanaz, mint eddig: nincs jelszokeres, nincs vedett fejlec", async () => {
    const { valasz } = await futtat("/termek/hanna?v_id=1")
    expect(valasz.status).toBe(301)
    expect(valasz.headers.get("www-authenticate")).toBeNull()
    expect(valasz.headers.get("x-robots-tag")).toBeNull()
  })
})
