import { readdirSync } from "node:fs"
import { join } from "node:path"

import { afterEach, describe, expect, it, vi } from "vitest"

import {
  TARTALMI_OLDAL_HANDLE,
  tartalomDatum,
  tartalomKepekOptimalizalva,
  tartalomNyelvE,
  tartalomTorzs,
  tartalomTorzsOlvashato,
} from "./tartalom-torzs"

/**
 * A TUDASTAR TORZSE (d99794b8). MI PIROSIT: ha az angol szegmens is megkapja a magyar tartalmat; ha a tarolt HTML-ben allo szkript, esemeny-
 * kezelo vagy `javascript:` cim atmegy a megjelenitesre (a megjelenito sosem bizik a tarolt szovegben); ha egy csak ures cimkekbol allo torzs
 * ures dobozt rajzol; ha a datum nem budapesti napra szamol.
 */
describe("TARTALMI_OLDAL_HANDLE", () => {
  it("minden handle-nek van útvonal-mappája", () => {
    const gyoker = join(__dirname, "..", "..", "app", "[countryCode]", "(main)")
    const mappak = readdirSync(gyoker, { withFileTypes: true })
      .filter((m) => m.isDirectory())
      .map((m) => m.name)
    for (const handle of TARTALMI_OLDAL_HANDLE) expect(mappak).toContain(handle)
  })
})

describe("tartalomNyelvE", () => {
  it("csak a magyar szegmens", () => {
    expect(tartalomNyelvE("hu")).toBe(true)
    expect(tartalomNyelvE("en-hu")).toBe(false)
  })
})

describe("tartalomTorzs", () => {
  it("a szkriptet, az eseménykezelőt és a javascript: címet eldobja, a szöveget megtartja", () => {
    const tiszta =
      tartalomTorzs(
        '<p onclick="x()">Szia <a href="javascript:alert(1)">link</a></p><script>alert(1)</script>',
      ) ?? ""
    expect(tiszta).toContain("Szia")
    expect(tiszta).not.toMatch(/<script|onclick|javascript:/i)
  })

  it("üres vagy csak üres cimkékből álló törzsre null", () => {
    expect(tartalomTorzs("<p></p> <p></p>")).toBeNull()
    expect(tartalomTorzs(null)).toBeNull()
  })

  it("a kép megmarad (a cikk képei a törzsben állnak)", () => {
    expect(
      tartalomTorzs(
        '<p><img src="https://commerce-stage.acropora.hu/static/a.webp" alt="Egy korall"></p>',
      ),
    ).toContain("<img")
  })
})

describe("tartalomDatum", () => {
  it("magyar, budapesti napra számol", () => {
    // 2024-05-31 22:30 UTC már június 1 Budapesten (nyári idő, UTC+2)
    expect(tartalomDatum("2024-05-31T22:30:00.000Z")).toBe("2024. június 1.")
  })

  it("rossz vagy hiányzó értékre null, nem Invalid Date", () => {
    expect(tartalomDatum("nem datum")).toBeNull()
    expect(tartalomDatum(null)).toBeNull()
  })
})

/**
 * A TORZS KEPEI (acrobot 66844). MI PIROSIT: ha egy `/static/` kep meret ellenere nem kap `srcset`-et (mobilon a teljes fajl jon); ha nem lusta;
 * ha meret nelkuli, masik hostu vagy `http:` kep is atirodik (az optimalizalo a nem engedelyezett cimre 400-at ad, a kep ures lenne); ha egy
 * `alt`-ban allo idezojel kitorne az attributumbol; ha a tisztito utan a `tartalomTorzs` a kepeket nem optimalizalja.
 */
describe("a törzs képei", () => {
  afterEach(() => vi.unstubAllEnvs())

  const HATTER = "https://commerce-stage.acropora.hu"
  const SAJAT = `${HATTER}/static/1796-blog-a.jpg`
  const kep = (
    src: string,
    extra = ' width="1200" height="628"',
    alt = "Egy kép",
  ) => `<p><img src="${src}" alt="${alt}"${extra}></p>`

  it("a méretes, /static/ című kép srcset-et, sizes-t, méretet és lusta betöltést kap", () => {
    const ki = tartalomKepekOptimalizalva(kep(SAJAT), HATTER)
    expect(ki).toMatch(/srcset="[^"]*\/_next\/image\?url=[^"]+ \d+w/)
    expect(ki).toContain('sizes="(min-width: 760px) 696px, calc(100vw - 64px)"')
    expect(ki).toContain('width="1200" height="628"')
    expect(ki).toContain('loading="lazy"')
    expect(ki).toContain('alt="Egy kép"')
  })

  it("a meret nélküli, a másik hostú, a http: és a relatív kép változatlan", () => {
    for (const html of [
      kep(SAJAT, ""),
      kep("https://evil.example/static/a.jpg"),
      kep("http://commerce-stage.acropora.hu/static/a.jpg"),
      kep("/static/a.jpg"),
      kep("https://commerce-stage.acropora.hu/masik/a.jpg"),
    ])
      expect(tartalomKepekOptimalizalva(html, HATTER)).toBe(html)
  })

  it("az alt idézőjele és a < nem tör ki az attribútumból", () => {
    const ki = tartalomKepekOptimalizalva(
      kep(SAJAT, ' width="10" height="10"', "a &quot;b&quot; &lt;c&gt;"),
      HATTER,
    )
    // a kep tenyleg atirodott (kulonben a bemenet alt-ja maga igazolna a vizsgalatot)
    expect(ki).toContain("srcset=")
    expect(ki).toContain('alt="a &quot;b&quot; &lt;c&gt;"')
    expect(ki).not.toMatch(/alt="[^"]*"[^ >]/)
  })

  it("háttér-cím nélkül (üres vagy hibás címmel, és üres környezettel) semmi sem változik", () => {
    // az alapertelmezett cim a kornyezetbol jon: a CI-ben be van allitva, helyben nem, ezert a teszt SAJAT erteket allit
    vi.stubEnv("NEXT_PUBLIC_MEDUSA_BACKEND_URL", "")
    expect(tartalomKepekOptimalizalva(kep(SAJAT))).toBe(kep(SAJAT))
    expect(tartalomKepekOptimalizalva(kep(SAJAT), "")).toBe(kep(SAJAT))
    expect(tartalomKepekOptimalizalva(kep(SAJAT), "nem cim")).toBe(kep(SAJAT))
  })

  it("a tartalomTorzs a tisztítás után optimalizál, és a szkriptet továbbra is eldobja", () => {
    // a torzs a hatter cimet a kornyezetbol veszi (ugyanaz a valtozo, mint a next.config remotePatterns-eben)
    vi.stubEnv("NEXT_PUBLIC_MEDUSA_BACKEND_URL", HATTER)
    const ki = tartalomTorzs(`${kep(SAJAT)}<script>alert(1)</script>`) ?? ""
    expect(ki).toContain("srcset=")
    expect(ki).not.toMatch(/<script/i)
  })
})

/**
 * A CIKK TORZSE OLVASASHOZ (A v2, Balazs 12-14: "az elso ket bekezdes csupa felkover"). MI PIROSIT: ha a vezeto csupa felkover bekezdes megmarad felkoveren; ha a kozepso mondat-hosszu felkover bekezdes is kozcim lesz (vagy a
 * ponttal vegzodo rovid); ha a vegyes (szoveg + felkover) bekezdes atalakul; ha a szoveg barmi mas elveszik vagy valtozik; ha a harmadiknal tobb vezeto lesz bevezeto; ha ures bemenetre nem `null` jon.
 */
describe("tartalomTorzsOlvashato", () => {
  const strip = (h: string) =>
    h
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " ")
      .trim()
  const html = (be: string) => tartalomTorzsOlvashato(be)!

  it("the leading all-bold paragraphs become the lead (no bold), counted", () => {
    const be =
      "<p><strong>Nektek is feltűnt?</strong></p>\n<p><strong>A medencéd fényviszonyai állandók.</strong></p>\n<p>A korallban <strong>élő</strong> algák.</p>"
    const ki = html(be)
    expect(ki.vezeto).toBe(2)
    expect(ki.kozcim).toBe(0)
    expect(ki.html).toContain(
      '<p class="tartalom-bevezeto">Nektek is feltűnt?</p>',
    )
    expect(ki.html).toContain(
      '<p class="tartalom-bevezeto">A medencéd fényviszonyai állandók.</p>',
    )
    expect(ki.html).toContain("<p>A korallban <strong>élő</strong> algák.</p>")
  })

  it("a short question-like bold paragraph right after the lead is a heading, not a third lead (the real article's shape)", () => {
    const be =
      "<p><strong>Nektek is feltűnt, hogy rövidülnek a nappalok? Már korán sötétedik, de nem az akváriumról beszélünk.</strong></p>" +
      "<p><strong>A medencéd fényviszonyai elméletileg állandók egész évben, mégis vannak kivételes esetek.</strong></p>" +
      "<p><strong>Miért szükséges az állandóság és miért nem jobb a több fény?</strong></p><p>A korallban élő algák.</p>"
    const ki = html(be)
    expect(ki.vezeto).toBe(2)
    expect(ki.kozcim).toBe(1)
    expect(ki.html).toContain(
      "<h2>Miért szükséges az állandóság és miért nem jobb a több fény?</h2>",
    )
  })

  it("a multi-line all-bold lead (one paragraph with <br>) is a lead too: the bold is gone, the line breaks stay (Picasso 73395, the TOP 5 article)", () => {
    const be =
      "<p><strong>TOP 5 kezdőknek ajánlott korall<br /><br />Most fontolgatod, hogy korallos akváriumot indítasz?<br />A legjobb helyen vagy!</strong></p><p>Szöveg.</p>"
    const ki = html(be)
    expect(ki.vezeto).toBe(1)
    expect(ki.html).toContain(
      '<p class="tartalom-bevezeto">TOP 5 kezdőknek ajánlott korall<br /><br />Most fontolgatod, hogy korallos akváriumot indítasz?<br />A legjobb helyen vagy!</p>',
    )
    expect(ki.html).not.toContain("<strong>")
    expect(ki.html).toContain("<p>Szöveg.</p>")
  })

  it("separate bold blocks joined by <br> are a lead too", () => {
    const be =
      "<p><strong>Első sor.</strong><br /><strong>Második sor.</strong></p><p>Szöveg.</p>"
    const ki = html(be)
    expect(ki.vezeto).toBe(1)
    expect(ki.html).toContain(
      '<p class="tartalom-bevezeto">Első sor.<br />Második sor.</p>',
    )
  })

  it("a paragraph with text outside the bold, even beside <br>, is not a lead", () => {
    const be = "<p><strong>Kiemelt</strong><br />és normál szöveg</p>"
    expect(html(be).vezeto).toBe(0)
    expect(html(be).html).toBe(be)
  })

  it("a later short all-bold paragraph ending in a question mark (or no punctuation) is a heading, counted", () => {
    const be =
      "<p>Szöveg.</p><p><strong>Miért szükséges az állandóság?</strong></p><p>Válasz.</p>" +
      "<p><strong>Összefoglalás</strong></p><p>Vég.</p>"
    const ki = html(be)
    expect(ki.kozcim).toBe(2)
    expect(ki.html).toContain("<h2>Miért szükséges az állandóság?</h2>")
    expect(ki.html).toContain("<h2>Összefoglalás</h2>")
  })

  it("a note ('Fontos:' / 'Tipp:' / ending in a full stop / long) stays bold, it is not a heading (Picasso 73346)", () => {
    const be =
      "<p>Szöveg.</p><p><strong>Fontos:</strong></p><p>x</p><p><strong>Tipp: lassan.</strong></p><p>y</p>" +
      "<p><strong>Ez egy rövid, de pontra végződő kiemelés.</strong></p><p>z</p>" +
      `<p><strong>${"hosszú ".repeat(30)}?</strong></p><p>Vég.</p>`
    const ki = html(be)
    expect(ki.kozcim).toBe(0)
    expect(ki.html).toContain("<p><strong>Fontos:</strong></p>")
    expect(ki.html).toContain("<p><strong>Tipp: lassan.</strong></p>")
    expect(ki.html).toContain(
      "<p><strong>Ez egy rövid, de pontra végződő kiemelés.</strong></p>",
    )
  })

  it("two all-bold paragraphs in a row are not headings (that is emphasis)", () => {
    const be =
      "<p>Szöveg.</p><p><strong>Egy kérdés?</strong></p><p><strong>Még egy kérdés?</strong></p><p>Vég.</p>"
    const ki = html(be)
    expect(ki.kozcim).toBe(1)
    // az ELSO mellett ott a masodik: az elso marad felkover, csak az utolso (utana mar normal bekezdes) lesz kozcim
    expect(ki.html).toContain("<p><strong>Egy kérdés?</strong></p>")
    expect(ki.html).toContain("<h2>Még egy kérdés?</h2>")
  })

  it("a mixed paragraph (text and bold) is untouched", () => {
    const be = "<p>Ha<strong> fénycsöves lámpá</strong>d van.</p>"
    expect(html(be).html).toBe(be)
  })

  it("at most three leading paragraphs are lead; the text content is never changed", () => {
    const be = [1, 2, 3, 4, 5]
      .map((n) => `<p><strong>Bekezdés ${n}.</strong></p>`)
      .join("")
    const ki = html(be)
    expect(ki.vezeto).toBe(3)
    expect(strip(ki.html)).toBe(strip(be))
  })

  it("nothing in, null out", () => {
    expect(tartalomTorzsOlvashato(null)).toBeNull()
    expect(tartalomTorzsOlvashato("")).toBeNull()
  })
})
