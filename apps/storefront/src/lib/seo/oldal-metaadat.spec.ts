import { nemElerhetoLapCim } from "@lib/util/eladott-darab"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"

import { describe, expect, it } from "vitest"

import { lapozottCim } from "@lib/util/belso-lap-metaadat"
import { STORE_DESCRIPTION } from "@lib/store"
import { valogatasLeirasForrasa } from "@lib/util/valogatas"

import {
  ANGOL_HELYKITOLTOK,
  angolSzo,
  kategoriaLeiras,
  keresesMetaadat,
  kezdolapLeiras,
  lapCim,
  LEIRAS_MAX,
  leirasSzovegbol,
  markaLeiras,
  openGraph,
  termekLeiras,
  termekSajatLeiras,
  termekRobots,
  termekRobotsJel,
} from "./oldal-metaadat"

/**
 * AZ OLDALAK METAADATA (SEO frontend FE-1, a CI SEO-tesztek elso darabjai,
 * Balazs 15. pontja szerint: title, meta description, nincs angol helykitolto).
 *
 * MI PIROSIT: ha a termeklap leirasa a cim masolata; ha egy lap leirasa ures;
 * ha angol helykitolto ter vissza (egy uj lapon is: a forras-ellenorzes minden
 * lapot atnez).
 */
function forrasFajlok(mappa: string): string[] {
  const talalt: string[] = []
  for (const nev of readdirSync(mappa)) {
    const ut = join(mappa, nev)
    if (statSync(ut).isDirectory()) talalt.push(...forrasFajlok(ut))
    else talalt.push(ut)
  }
  return talalt
}

const angol = (szoveg: string) => ANGOL_HELYKITOLTOK.some((m) => m.test(szoveg))

describe("rövid leírás HTML-ből", () => {
  it("a jelölést és a felesleges szóközt eldobja", () => {
    expect(leirasSzovegbol("<p>Erős   <b>LED</b>&nbsp;lámpa</p>")).toBe(
      "Erős LED lámpa",
    )
  })

  it("üres szövegre null, hogy a következő forrás jöhessen", () => {
    expect(leirasSzovegbol("<p>  </p>")).toBeNull()
    expect(leirasSzovegbol(null)).toBeNull()
  })

  it("hosszú szöveget szóhatáron vág, a határon belül", () => {
    const hosszu = "szó ".repeat(80)
    const vagott = leirasSzovegbol(hosszu)!
    expect(vagott.length).toBeLessThanOrEqual(LEIRAS_MAX)
    expect(vagott.endsWith("…")).toBe(true)
    expect(vagott).not.toMatch(/sz…$/)
  })
})

describe("a terméklap leírása", () => {
  const termek = {
    title: "Hanna HI780-25 pH reagens",
    description: "<p>A teljes leírás első mondata.</p>",
    metadata: { unas_short_description: "<p>Rövid leírás a listából.</p>" },
  }

  /*
    SEO P0 P1 12. pont. MI PIROSÍTJA: ha a kirakat a SEO-leírást nem olvasná,
    és a rövid leírás nyerne; vagy ha egy üres SEO-leírás kiütné a rövidet.
  */
  it("a SEO-leírás nyer, ha van; üresen a rövid leírás jön", () => {
    const seo = {
      ...termek,
      metadata: {
        ...termek.metadata,
        seo_description: "<p>A jóváhagyott SEO-leírás.</p>",
      },
    }
    expect(termekLeiras(seo)).toBe("A jóváhagyott SEO-leírás.")
    expect(
      termekLeiras({
        ...termek,
        metadata: { ...termek.metadata, seo_description: "  " },
      }),
    ).toBe("Hanna HI780-25 pH reagens. Rövid leírás a listából.")
  })

  /*
    A KORALL-SZABALY (spec v2): ha a rövid leírás szövege nem nevezi a termék első szavát (a márkát), a leírás a rövidített névvel kezdődik. MI PIROSÍT: ha az előtag elmaradna; ha a márkát nevező szövegnél is
    odakerülne (ott a szöveg marad magában).
  */
  it("a rövid leírásból jön, ha van; a márkát nem nevező szöveg elé a név kerül", () => {
    expect(termekLeiras(termek)).toBe(
      "Hanna HI780-25 pH reagens. Rövid leírás a listából.",
    )
    expect(
      termekLeiras({
        ...termek,
        metadata: { unas_short_description: "<p>A Hanna reagens gyors.</p>" },
      }),
    ).toBe("A Hanna reagens gyors.")
  })

  it("rövid leírás nélkül a leírás eleje", () => {
    expect(termekLeiras({ ...termek, metadata: {} })).toBe(
      "A teljes leírás első mondata.",
    )
  })

  /*
    S5: a strukturális adat leírása a lánc első három lépése. MI PIROSÍTJA: ha
    a negyedik lépés (a sablonmondat) bekerülne a Product blokkba; ha a hosszabb
    keret nem érvényesülne.
  */
  it("a saját leírás a sablonmondat nélkül: semmi esetén null, és a keret állítható", () => {
    expect(termekSajatLeiras({ metadata: null })).toBeNull()
    expect(termekSajatLeiras({ description: "  <p> </p> " })).toBeNull()
    expect(termekSajatLeiras(termek)).toBe("Rövid leírás a listából.")
    const hosszu = { description: `<p>${"szó ".repeat(200)}</p>` }
    expect(termekSajatLeiras(hosszu)?.length).toBeLessThanOrEqual(155)
    expect(termekSajatLeiras(hosszu, 500)?.length).toBeGreaterThan(155)
    expect(termekSajatLeiras(hosszu, 500)?.length).toBeLessThanOrEqual(500)
  })

  it("semmi nélkül egy magyar mondat, és sosem a cím másolata", () => {
    const leiras = termekLeiras({ title: termek.title, metadata: null })
    expect(leiras).not.toBe(termek.title)
    expect(leiras).toContain(termek.title)
    expect(angol(leiras)).toBe(false)
  })
})

describe("a többi oldaltípus", () => {
  it("kezdőlap, kategória és márka: nem üres, magyar leírás", () => {
    for (const leiras of [
      kezdolapLeiras(),
      kategoriaLeiras("Szivattyúk"),
      kategoriaLeiras("Szivattyúk", ""),
      markaLeiras("Boyu"),
    ]) {
      expect(leiras.length).toBeGreaterThan(10)
      expect(angol(leiras)).toBe(false)
    }
  })

  it("a saját leírás elsőbbséget kap", () => {
    expect(kategoriaLeiras("Szivattyúk", "<p>Áramoltatók.</p>")).toBe(
      "Áramoltatók.",
    )
  })

  it("keresés: a kifejezés a címben, anélkül az összes termék", () => {
    expect(keresesMetaadat(" hanna ").cim).toBe(lapCim("Keresés: hanna"))
    expect(keresesMetaadat(null).cim).toBe(lapCim("Összes termék"))
    expect(angol(keresesMetaadat(null).leiras)).toBe(false)
  })

  /*
    A STORE (ÖSSZES TERMÉK) META LEÍRÁSA NEM RÖVID (nautilus audit S13, 2026-12-16): a 37 karakteres „Az Acropora webáruház összes terméke.” a találati
    listában üresnek hat. MI PIROSÍT: ha a leírás 70 karakter alá esik vagy a 155 fölé megy (a találati lista levágja), magyarul és angolul is; ha a bolt
    neve nem áll benne.
  */
  it("az összes termék leírása 70 és 155 karakter közt van, a bolt nevével, mindkét nyelven", () => {
    for (const locale of ["hu", "en"] as const) {
      const leiras = keresesMetaadat(null, locale).leiras
      expect(leiras.length).toBeGreaterThanOrEqual(70)
      expect(leiras.length).toBeLessThanOrEqual(155)
      expect(leiras).toContain("Acropora")
    }
  })

  it("OpenGraph: magyar nyelv, bolt neve, a kanonikus cím, ha van", () => {
    expect(
      openGraph({ cim: "C", leiras: "L", url: "/hu/termek/x" }),
    ).toMatchObject({
      locale: "hu_HU",
      siteName: expect.any(String),
      type: "website",
      url: "/hu/termek/x",
    })
    expect(openGraph({ cim: "C", leiras: "L" })).not.toHaveProperty("url")
  })
})

/**
 * MINDEN LAP STATIKUS CIME ES LEIRASA, A FORRASBOL. Egy uj lap, ami a starter
 * angol helykitoltojevel jon, itt pirosra valt, akkor is, ha a fenti
 * fuggvenyeket meg sem hivja.
 */
describe("egyetlen lap sem ad angol helykitöltőt", () => {
  it("a lapok `title` és `description` szövegei", () => {
    const gyoker = join(__dirname, "..", "..", "app")
    const talalatok: string[] = []
    let lapok = 0
    for (const ut of forrasFajlok(gyoker)) {
      if (!/(^|\/)(page|layout|not-found)\.tsx$/.test(ut)) continue
      lapok += 1
      const forras = readFileSync(ut, "utf8")
      for (const m of Array.from(
        forras.matchAll(/\b(title|description):\s*["`]([^"`]+)["`]/g),
      ))
        // a `${...}` kifejezes kod, nem szoveg (pl. `${STORE_NAME}`): kimarad
        if (angol(m[2]!) || angolSzo(m[2]!.replace(/\$\{[^}]*\}/g, " ")))
          talalatok.push(`${relative(gyoker, ut)}: ${m[1]} = ${m[2]}`)
    }
    // ismert pozitiv kontroll: a kereso tenyleg lapokat latott
    expect(lapok).toBeGreaterThan(20)
    expect(talalatok).toEqual([])
  })

  /*
    A METAADAT A `modules/` ALA IS KOLTOZHET (FE-7 3. resz: a store-lap
    metaadata a `store-lap-torzs.tsx`-ben all, mert harom ut hasznalja).
    Barracuda elozetes reviewja szerint a fenti ellenorzes ezt nem latta volna:
    egy angol "Store" ott csendben visszaterhetett. Minden modul, ami `Metadata`
    tipust ad, ugyanazt a vizsgalatot kapja.
  */
  it("a metaadatot adó modulok szövegei is", () => {
    const gyoker = join(__dirname, "..", "..", "modules")
    const talalatok: string[] = []
    const vizsgalt: string[] = []
    for (const ut of forrasFajlok(gyoker)) {
      if (!/\.tsx?$/.test(ut) || /\.spec\./.test(ut)) continue
      const forras = readFileSync(ut, "utf8")
      if (!/\bMetadata\b/.test(forras)) continue
      vizsgalt.push(relative(gyoker, ut))
      for (const m of Array.from(
        forras.matchAll(/\b(title|description):\s*["`]([^"`]+)["`]/g),
      ))
        if (angol(m[2]!) || angolSzo(m[2]!.replace(/\$\{[^}]*\}/g, " ")))
          talalatok.push(`${relative(gyoker, ut)}: ${m[1]} = ${m[2]}`)
    }
    // pozitiv kontroll: a store-lap metaadata tenyleg a vizsgaltak kozott van
    expect(vizsgalt).toContain(
      join("store", "templates", "store-lap-torzs.tsx"),
    )
    expect(talalatok).toEqual([])
  })
})

describe("angol szó a statikus szövegben", () => {
  it("a régi visszaigazoló lap szövegét a lista nélkül is megfogja", () => {
    // a 343b6da-ban ez allt az order/[id]/confirmed lapon; a tiltolista nem latta
    expect(angolSzo("Order Confirmed")).toBe("Order")
    expect(angolSzo("You purchase was successful")).toBe("purchase")
    expect(angolSzo("Explore all of our products.")).not.toBeNull()
  })

  it("magyar szövegben ékezet mellett sem talál hamisan", () => {
    for (const s of [
      "Rendelés visszaigazolása",
      "A rendelésedet sikeresen leadtad.",
      "E-mail-cím megerősítése",
      "Állatok és korallok",
      "Összes termék | Acropora",
      "Kosár",
      "Pénztár",
    ])
      expect(angolSzo(s), s).toBeNull()
  })
})

/**
 * A TERMÉK SAJÁT ROBOTS-DÖNTÉSE (t13, kártya cc404355). Élesen két termék
 * hordozza (Blue Life Nitrate FX 250 és 500 ml, mindkettő „noindex, nofollow”).
 * MI PIROSÍTJA: a jel nem hat; a nofollow akkor is megjelenik, ha a forrás nem
 * mondja; egy jel nélküli termék noindex lesz.
 */
describe("a termék saját robots-döntése", () => {
  it("a forrás mindkét tokenje számít", () => {
    expect(termekRobots({ seo_robots: "noindex, nofollow" })).toEqual({
      index: false,
      follow: false,
    })
    expect(termekRobots({ seo_robots: "NOINDEX" })).toEqual({
      index: false,
      follow: true,
    })
  })

  it("a „none” a noindex és a nofollow együtt (barracuda #548)", () => {
    expect(termekRobots({ seo_robots: "none" })).toEqual({
      index: false,
      follow: false,
    })
    expect(termekRobotsJel({ seo_robots: "nonexistent" }).noindex).toBe(false)
  })

  it("jel nélkül, vagy noindex nélküli jellel indexelhető", () => {
    for (const metadata of [
      null,
      {},
      { seo_robots: "index, follow" },
      { seo_robots: 1 },
    ])
      expect(termekRobots(metadata as never)).toEqual({
        index: true,
        follow: true,
      })
    expect(termekRobotsJel({ seo_robots: "noindexed" }).noindex).toBe(false)
  })
})

/**
 * AZ ANGOL UT METAADATA (2026-11-03): a cim- es leiras-sablonok a lap nyelven
 * allnak, a magyar utak valtozatlanok. MI PIROSIT: ha az angol uton magyar
 * mondat marad; ha a magyar ut szovege elmozdul; ha egy sajat (adat) leiras
 * lefordulna vagy elveszne; ha az OpenGraph nyelve nem koveti a lapet.
 */
describe("az angol út metaadata", () => {
  it("a kezdőlap leírása: magyarul a bolt mondata, angolul az angol", () => {
    expect(kezdolapLeiras()).toBe(STORE_DESCRIPTION)
    expect(kezdolapLeiras("hu")).toBe(STORE_DESCRIPTION)
    expect(kezdolapLeiras("en")).toBe(
      "Marine aquarium web shop: corals, fish, invertebrates, equipment, chemicals and food.",
    )
  })

  it("a kategória, a márka és a termék sablonmondata a lap nyelvén áll", () => {
    expect(kategoriaLeiras("Világítás")).toBe(
      "A(z) Világítás kategória termékei az Acropora webáruházban.",
    )
    expect(kategoriaLeiras("Világítás", null, "en")).toBe(
      "Products in the Világítás category at the Acropora web shop.",
    )
    expect(markaLeiras("ATI", null, "en")).toBe(
      "Products of the ATI brand at the Acropora web shop.",
    )
    expect(termekLeiras({ title: "Radion XR15" }, "en")).toBe(
      "Radion XR15: order from the Acropora web shop.",
    )
    expect(termekLeiras({ title: "Radion XR15" })).toBe(
      "Radion XR15: rendelés az Acropora webáruházban.",
    )
  })

  it("a saját leírás adat: az angol úton sem fordul, és nem vész el", () => {
    expect(kategoriaLeiras("X", "<p>Saját magyar leírás.</p>", "en")).toBe(
      "Saját magyar leírás.",
    )
    expect(markaLeiras("X", "Own text", "en")).toBe("Own text")
    expect(
      termekLeiras(
        { title: "T", metadata: { seo_description: "SEO szöveg" } },
        "en",
      ),
    ).toBe("SEO szöveg")
  })

  it("a keresés és az összes termék cime és leírása a lap nyelvén áll", () => {
    expect(keresesMetaadat("led")).toEqual({
      cim: "Keresés: led | Acropora",
      leiras: "Találatok erre: „led” az Acropora webáruházban.",
    })
    expect(keresesMetaadat("led", "en")).toEqual({
      cim: "Search: led | Acropora",
      leiras: "Results for “led” at the Acropora web shop.",
    })
    expect(keresesMetaadat(null, "en")).toEqual({
      cim: "All products | Acropora",
      leiras:
        "The full range of the Acropora web shop: marine aquarium products, corals, filters, pumps, lighting and water treatment in one place.",
    })
    expect(keresesMetaadat(null).cim).toBe("Összes termék | Acropora")
  })

  it("a válogatás tartaléka a lap nyelvén áll, a saját szöveg előnyben", () => {
    const v = { title: "Akciós LED", meta_description: null, intro: null }
    expect(valogatasLeirasForrasa(v)).toBe(
      "Akciós LED: válogatás az Acropora webáruházban.",
    )
    expect(valogatasLeirasForrasa(v, "en")).toBe(
      "Akciós LED: a selection at the Acropora web shop.",
    )
    expect(
      valogatasLeirasForrasa({ ...v, intro: "Saját bevezető" }, "en"),
    ).toBe("Saját bevezető")
  })

  it("a lapozott cím lapszáma a lap nyelvén áll, a sablon-cím érintetlen", () => {
    expect(lapozottCim("Címke | Acropora", 2)).toBe(
      "Címke | Acropora (2. oldal)",
    )
    expect(lapozottCim("Címke | Acropora", 2, "en")).toBe(
      "Címke | Acropora (page 2)",
    )
    const sablon = { default: "x", template: "%s" }
    expect(lapozottCim(sablon, 2, "en")).toBe(sablon)
  })

  it("az OpenGraph nyelve követi a lapét", () => {
    const alap = { cim: "C", leiras: "L" }
    expect(openGraph(alap)).toMatchObject({ locale: "hu_HU" })
    expect(openGraph({ ...alap, locale: "hu" })).toMatchObject({
      locale: "hu_HU",
    })
    expect(openGraph({ ...alap, locale: "en" })).toMatchObject({
      locale: "en_US",
    })
  })
})

describe("a lapcím a katalógus dupla szóközét egyre vonja", () => {
  it("a termék neve a címben egy szóközzel áll, a bolt neve mellett", () => {
    expect(lapCim("Tubastrea  faulkneri (Orange) - napkorall")).toBe(
      "Tubastrea faulkneri (Orange) - napkorall | Acropora",
    )
    expect(lapCim("  Coral Wow!  250ml \t- táp\n")).toBe(
      "Coral Wow! 250ml - táp | Acropora",
    )
  })

  it("az ékezetek és a jelek változatlanok, az egyszeres szóköz is", () => {
    expect(lapCim("Árvíztűrő tükörfúrógép (Ő)")).toBe(
      "Árvíztűrő tükörfúrógép (Ő) | Acropora",
    )
  })

  it("a nem elérhető darab címe is: az előtag, az egy szóközös név, a bolt", () => {
    expect(nemElerhetoLapCim("Coral  Wow!  250ml", "Nem elérhető: ")).toBe(
      "Nem elérhető: Coral Wow! 250ml | Acropora",
    )
  })
})
