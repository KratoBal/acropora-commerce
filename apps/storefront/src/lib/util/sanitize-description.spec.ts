import { readFileSync } from "fs"
import { join } from "path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { sanitizeDescription } from "./sanitize-description"

/**
 * A fixtúrák VALÓDI termékleírások a 2026-09-02-i UNAS exportból, alakonként
 * egy. Nem kitalált bemenetek: egy kitalált fixtúra a saját feltevésünket méri,
 * nem a katalógust.
 *
 * A `__fixtures__/leiras/manifest.json` mondja meg, melyik termékből, melyik
 * mezőből (`Short` vagy `Long`) és milyen `IsHtml` érték mellett.
 *
 * A tíz fájl md5 szerint KÜLÖNBÖZŐ, és ez nem magától értetődő: az első
 * válogatásnál a `lista.html` bájtra azonos volt a `meta-charset.html` fájllal,
 * tehát tíz fájl mellett csak kilenc különböző bemenet állt volna. A fixtúrák
 * SZÁMA nem ugyanaz, mint a lefedett esetek száma.
 */
const fixtura = (nev: string) =>
  readFileSync(join(__dirname, "__fixtures__", "leiras", `${nev}.html`), "utf8")

describe("leírás-tisztítás: a valódi katalógus alakjai", () => {
  /**
   * A LEGFONTOSABB ÁLLÍTÁS. 189 termék műszaki adatai `td`/`tr` elemekben
   * állnak, 5362 `td.style` és 2655 `tr.style` attribútummal. Ha a
   * táblázat-jelölők kiesnek, ezek egyetlen szövegfolyammá olvadnak -- nem
   * stílus-kérdés, hanem olvashatóság.
   */
  it("a műszaki táblázat átmegy, a formázásával együtt", () => {
    const ki = sanitizeDescription(fixtura("tablazat-style"))!
    expect(ki).toContain("<table")
    expect(ki).toContain("<td")
    expect(ki).toContain("style=")
  })

  /**
   * A YOUTUBE-BEÁGYAZÁS HELYŐRZŐVÉ ÍRÓDIK (kártya dc8cabd2). A mért ok: a beágyazott iframe a lap megnyitásakor, hozzájárulás
   * ELŐTT 19 hívást tett a youtube.com és a doubleclick.net felé, és öt sütit írt. A helyőrző csak a videó azonosítóját tartja meg.
   */
  it("a youtube-beágyazásból helyőrző lesz: nincs iframe, nincs youtube-cím, a videó azonosítója megmarad", () => {
    const ki = sanitizeDescription(fixtura("iframe-youtube"))!
    expect(ki).not.toContain("<iframe")
    expect(ki).not.toMatch(/youtube(-nocookie)?\.com\/embed/)
    const azonosito = /data-yt-embed="([A-Za-z0-9_-]{11})"/.exec(ki)?.[1]
    expect(azonosito).toBeTruthy()
    expect(ki).toContain(`data-yt-betolt="${azonosito}"`)
    expect(ki).toContain("Videó betöltése")
    expect(ki).toContain(`href="https://www.youtube.com/watch?v=${azonosito}"`)
    // a helyőrző maga nem hív semmit: nincs kép, nincs szkript, nincs keret
    expect(ki).not.toMatch(/<(img|script|iframe)\b/i)
  })

  it("a protokoll-relatív és a nocookie cím is helyőrző, a lekérdezés (si=) elesik", () => {
    const ki = sanitizeDescription(
      '<p>a</p><iframe src="//www.youtube.com/embed/xDhs3jEA6oA?si=h1oHvHAB0VRLqke6&amp;t=5" width="560"></iframe>' +
        '<iframe src="https://www.youtube-nocookie.com/embed/c1BvXRULiSM"></iframe>',
    )!
    expect(ki).not.toContain("<iframe")
    expect(ki).toContain('data-yt-embed="xDhs3jEA6oA"')
    expect(ki).toContain('data-yt-embed="c1BvXRULiSM"')
    expect(ki).not.toContain("si=")
    expect(ki).not.toContain("h1oHvHAB0VRLqke6")
  })

  it("érvénytelen azonosító, nem /embed/ út, hasonló hoszt és idegen hoszt: semmi sem marad (se iframe, se helyőrző)", () => {
    for (const src of [
      "https://www.youtube.com/embed/rovid",
      "https://www.youtube.com/embed/xDhs3jEA6oAtulhosszu",
      "https://www.youtube.com/embed/xDhs3jEA6o!",
      "https://www.youtube.com/watch?v=xDhs3jEA6oA",
      "https://www.youtube.com.evil.example/embed/xDhs3jEA6oA",
      "https://evilyoutube.com/embed/xDhs3jEA6oA",
      "http://www.youtube.com/embed/xDhs3jEA6oA",
      'https://www.youtube.com/embed/xDhs3jEA6oA" onload="x',
    ]) {
      const ki = sanitizeDescription(
        `<p>elotte</p><iframe src='${src}'></iframe>`,
      )!
      expect(ki, src).not.toContain("<iframe")
      expect(ki, src).not.toContain("data-yt-")
      expect(ki, src).not.toContain("onload")
    }
  })

  it("a csak videót tartalmazó leírás nem üres lap (a helyőrzőnek szövege van)", () => {
    expect(
      sanitizeDescription(
        '<iframe src="https://www.youtube.com/embed/xDhs3jEA6oA"></iframe>',
      ),
    ).not.toBeNull()
  })

  /**
   * A `<meta charset>` 1563 helyen áll, 431 leírás-mezőben, 400 terméknél, a
   * szöveg elején maradt szemétként. Egy termékleírásban semmit nem jelent.
   *
   * ÉS EZ A SZÁM A NYERS LEÍRÁSRA VONATKOZIK -- A RENDEZETT LAPON NULLA. A két
   * szám nem mond ellent egymásnak: ez a függvény SZÁNDÉKOSAN dobja el, tehát
   * aki a boltból lekért `description` mezőt méri, 1563-at kap, aki a lapon
   * megjelenő szöveget, nullát.
   *
   * AZÉRT ÁLL ITT, ÉS NEM KÜLÖN JEGYZETBEN: aki egyszer a két mérést egymás
   * mellé teszi, ELLENTMONDÁST fog látni, és a gyanú nem ezt az egy számot
   * fogja érinteni, hanem az egész mérést. A feloldás neve RÉTEG, és a helye
   * ott van, ahol az állítás lakik.
   */
  it("a meta kiesik, a körülötte álló tartalom marad", () => {
    const ki = sanitizeDescription(fixtura("meta-charset"))!
    expect(ki).not.toContain("<meta")
    // a forrás h2 fejléce egy szinttel lejjebb jön ki (kártya 4ea3d5cf: a lap h1-e a lap címe)
    expect(ki).toContain("<h3")
    expect(ki).toContain("<strong")
  })

  it("a külső hivatkozás megmarad, és nem ér vissza a lapra", () => {
    const ki = sanitizeDescription(fixtura("kulso-link"))!
    expect(ki).toContain("<a")
    expect(ki).toContain('href="http')
    expect(ki).toContain("noopener")
  })

  it("a beágyazott kép megmarad", () => {
    const ki = sanitizeDescription(fixtura("beagyazott-kep"))!
    expect(ki).toContain("<img")
    expect(ki).toContain('src="http')
  })

  it("a felsorolás megmarad", () => {
    const ki = sanitizeDescription(fixtura("lista"))!
    expect(ki).toContain("<ul")
    expect(ki).toContain("<li")
  })

  it("a jelölő nélküli szöveg változatlanul átmegy", () => {
    const ki = sanitizeDescription(fixtura("sima-szoveg"))!
    expect(ki).toContain("nyomelemtartály")
    expect(ki).not.toContain("<")
  })

  /**
   * 168 leírásban nincs semmilyen jelölő, és kettőben nyers `>` jel áll egy
   * ASCII nyílban (`szűrőrendszer -> csökkenti...`). A tisztítás `&gt;` alakra
   * escapeli, és a böngésző `->`-ként jeleníti meg.
   *
   * Ez az az eset, ami miatt a HTML-re váltás egyáltalán kockázat lehetne. Az
   * exportban NULLA olyan leírás van, ahol `<` betűt követ, és NULLA, amiben
   * `&` jel áll.
   */
  it("a sima szövegben álló ASCII nyíl nem esik szét", () => {
    const ki = sanitizeDescription(fixtura("nyilas-szoveg"))!
    expect(ki).toContain("-&gt;")
  })

  it("a ritkább szerkezeti jelölők átmennek", () => {
    const ki = sanitizeDescription(fixtura("ritka-jelolok"))!
    expect(ki).toContain("<blockquote")
    expect(ki).toContain("<table")
  })

  /**
   * Van olyan leírás, aminek a TELJES tartalma `<p></p> <p></p>`. Ilyenkor a
   * lapon nem üres doboznak kell megjelennie, hanem semminek.
   */
  it("a jelölő, amiben nincs szöveg, semmit nem ad", () => {
    expect(sanitizeDescription(fixtura("jelolo-szoveg-nelkul"))).toBeNull()
  })

  it("a hiányzó leírás semmit nem ad", () => {
    expect(sanitizeDescription(null)).toBeNull()
    expect(sanitizeDescription(undefined)).toBeNull()
    expect(sanitizeDescription("")).toBeNull()
  })
})

/**
 * SZINTETIKUS ESETEK -- ezek NEM a mai adatból jönnek.
 *
 * A 2026-09-02-i exportban NULLA `<script>`, NULLA `on*` eseménykezelő, NULLA
 * `javascript:` URL, NULLA `<object>`/`<embed>` és NULLA `data:text/html` áll.
 * Vagyis ezek nem leletek, hanem annak a mérései, amiért ez a modul létezik: a
 * leírásokat emberek szerkesztik a régi boltban, és a HOLNAPI szerkesztés ellen
 * épül az őrző.
 *
 * Aki innen számot vesz át, ezt ne mossa össze a valódi alakokkal.
 */
describe("leírás-tisztítás: amit nem szabad átengednie", () => {
  it("a script eltűnik, a körülötte álló szöveg marad", () => {
    const ki = sanitizeDescription(
      "<p>elotte</p><script>alert(1)</script><p>utana</p>",
    )!
    expect(ki).toContain("elotte")
    expect(ki).toContain("utana")
    expect(ki).not.toContain("<script")
    expect(ki).not.toContain("alert")
  })

  /**
   * A hivatkozás SZÖVEGE megmarad, csak a cím esik ki: ott a szöveg a tartalom.
   * Képnél és iframe-nél fordítva, lásd lentebb.
   */
  it("a javascript: cím kiesik, a link szövege marad", () => {
    const ki = sanitizeDescription(
      '<a href="javascript:alert(1)">kattints</a>',
    )!
    expect(ki).toContain("kattints")
    expect(ki).not.toContain("javascript:")
  })

  it("az eseménykezelő kiesik", () => {
    const ki = sanitizeDescription('<p onclick="alert(1)">szoveg</p>')!
    expect(ki).toContain("szoveg")
    expect(ki).not.toContain("onclick")
  })

  it("a data: URL nem lehet képforrás", () => {
    const ki =
      sanitizeDescription(
        '<img src="data:text/html,<script>alert(1)</script>" alt="x">',
      ) ?? ""
    expect(ki).not.toContain("data:text/html")
  })

  /**
   * KÉT állítás egyszerre, és a második a kalibráció leletéből jött: a tisztítás
   * eldobja a nem engedélyezett gépnévre mutató `src`-t, de az ÜRES
   * `<iframe></iframe>` elemet meghagyná -- vagyis egy üres dobozt a lapon.
   * Ezért van a modulban `exclusiveFilter`.
   */
  it("az idegen gépre mutató iframe eltűnik, nem üres dobozként marad", () => {
    const ki = sanitizeDescription(
      '<p>elotte</p><iframe src="https://evil.example/x"></iframe>',
    )!
    expect(ki).toContain("elotte")
    expect(ki).not.toContain("evil.example")
    expect(ki).not.toContain("<iframe")
  })

  /**
   * A `style` attribútum megmarad, mert a műszaki táblázatok tőle olvashatóak --
   * de csak azzal a 10 CSS tulajdonsággal, ami az exportban ténylegesen előfordul
   * ÉS a lapunkon is értelmes. Egyik sem tud elemet a lap fölé pozicionálni vagy
   * URL-t betölteni.
   *
   * A `color` NEM marad meg (lásd a lenti blokkot); ami marad, azt a `text-align` mutatja.
   */
  it("a ráfedésre alkalmas CSS kiesik, az ártalmatlan marad", () => {
    const ki = sanitizeDescription(
      '<div style="position:fixed;top:0;text-align:center">szoveg</div>',
    )!
    expect(ki).toContain("szoveg")
    expect(ki).toContain("text-align:center")
    expect(ki).not.toContain("position")
  })

  it("az object és az embed eltűnik", () => {
    const ki = sanitizeDescription(
      '<object data="x"></object><embed src="y"><p>marad</p>',
    )!
    expect(ki).toContain("marad")
    expect(ki).not.toContain("<object")
    expect(ki).not.toContain("<embed")
  })

  it("a style blokk eltűnik a tartalmával együtt", () => {
    const ki = sanitizeDescription(
      "<style>body{display:none}</style><p>marad</p>",
    )!
    expect(ki).toContain("marad")
    expect(ki).not.toContain("<style")
    expect(ki).not.toContain("display:none")
  })
})

/**
 * A LAP VILÁGA ADJA A SZÍNT -- ez NEM biztonsági szabály, és ezért áll külön.
 *
 * A fenti két blokk arról szól, mit nem szabad átengedni. Ez arról, hogy a régi
 * bolt FEHÉR lapjához választott színek a mi lapunkon rossz helyre kerülnek. A
 * termékoldal világát a termék adja (`data-vilag`): az élőlény lap sötét, a
 * műszaki világos.
 *
 * A mérés (2026-09-14, mind az 1494 teszt-boltbeli termék leírásán):
 *
 *   background-color   152 termék, 1052 előfordulás, ebből 1050 a #d9d9d9
 *   color              167 termék, 216-szor #ff0000 és 17-szer #000000
 *
 * És a kiszolgált lapon mérve (shop-staging, Lyrafarkú anthias): a csíkok
 * háttere rgb(217,217,217), a bennük álló szöveg oklch(0.72 0.012 250), a lap
 * oklch(0.17 0.016 250). Ez az a kombináció, amit Balázs kifogásolt.
 */
describe("leírás-tisztítás: a lap világa adja a színt", () => {
  const fixturaSzinekkel = () => sanitizeDescription(fixtura("zebra-szinek"))!

  /**
   * A fixtúra a Halichoeres chrysus (Sárga ajakoshal) leírása, ugyanabból a
   * 2026-09-02-i exportból, mint a többi. AZÉRT ez: egyetlen bemenetben áll
   * mind a három alak (7 zebra-háttér, 1 fekete szövegszín, 2 piros), tehát a
   * három állítás UGYANAZON a szövegen mérhető, nem háromféle bemeneten.
   */
  it("a zebra-háttér kiesik, a táblázat marad", () => {
    const ki = fixturaSzinekkel()
    expect(ki).toContain("<table")
    expect(ki).toContain("<td")
    expect(ki).not.toContain("background-color")
    expect(ki).not.toContain("d9d9d9")
  })

  /**
   * A SAJÁT SZÖVEGSZÍN NEM JÖN ÁT (Picasso 2026-12-28, 9. sor): sem a fekete (a sötét lapon láthatatlan lenne), sem a
   * piros figyelmeztetés (hibaüzenetnek látszott), sem a nevesített alak.
   */
  it("semmilyen szövegszín nem marad, a szöveg megmarad", () => {
    const ki = fixturaSzinekkel()
    expect(ki).not.toContain("#000000")
    expect(ki).not.toContain("#ff0000")
    expect(ki).toContain("Sárga ajakoshal")
    for (const szin of ["#ffffff", "#000", "black", "rgb(255,0,0)"]) {
      const egy = sanitizeDescription(`<p style="color:${szin}">szoveg</p>`)!
      expect(egy).toBe("<p>szoveg</p>")
    }
  })

  /**
   * ISMERT POZITÍV KONTROLL: a szabály a színt viszi el, nem a style
   * attribútumot. A táblázatok szélessége és magassága tőle függ (5362 td és
   * 2655 tr style attribútum az exportban).
   */
  it("a méretek a style attribútumban maradnak", () => {
    const ki = sanitizeDescription(
      '<td style="width:114px;color:#000000">szoveg</td>',
    )!
    expect(ki).toContain("width:114px")
    expect(ki).not.toContain("#000000")
  })
})

/*
  A JOGI SOR (Picasso 2026-12-28, 9. sor): a régi bolt táblázatának utolsó sora, üres címke-cella mellett. MI PIROSÍT: a sor
  bent marad; a címkés sor vagy a bekezdésben álló ugyanaz a mondat eltűnik; a többi sor elvész.
*/
describe("leírás-tisztítás: az élőállat jogi sora a táblázatban", () => {
  const MONDAT =
    "Felhívjuk szíves figyelmét, hogy a jelen hatályos törvények értelmében élő állatot (gerincest és gerinctelent egyaránt) nem áll módunkban házhoz szállítani."
  const tabla = (bal: string, jobb: string) =>
    `<table><tbody><tr><td><b>Érzékenység:</b></td><td>Nem érzékeny</td></tr><tr style="height:69px"><td>${bal}</td><td>${jobb}</td></tr></tbody></table>`

  it("az üres címke melletti jogi sor kimarad, a többi sor marad", () => {
    const ki = sanitizeDescription(
      tabla(
        "<span>&nbsp;</span>",
        `<p></p>\n<p><span style="color:#ff0000">${MONDAT}</span></p>`,
      ),
    )!
    expect(ki).not.toContain("Felhívjuk")
    expect(ki).toContain("Nem érzékeny")
    expect(ki.match(/<tr/g)).toHaveLength(1)
  })

  it("címkével álló sor és a táblázaton kívüli mondat marad", () => {
    expect(sanitizeDescription(tabla("Fontos:", MONDAT))!).toContain(
      "Felhívjuk",
    )
    expect(sanitizeDescription(`<p>${MONDAT}</p>`)!).toContain("Felhívjuk")
  })
})

/*
  EGY h1 A LAPON (kártya 4ea3d5cf): a terméklap saját címe a h1, ezért a leírás fejlécei egy szinttel lejjebb kerülnek.
  MI PIROSÍT: a leírásban h1 marad (nagybetűs vagy attribútumos alakban is); a fejlécek sorrendje megbomlik (egy h2 nem
  h3 lesz, vagy egy h5 elveszik); egy h6 eldobódik; a fejléc a stílusát elveszti.
*/
describe("leírás-tisztítás: a fejlécek egy szinttel lejjebb", () => {
  it("h1 -> h2 ... h5 -> h6, a sorrend megmarad, a h6 h6 marad", () => {
    expect(
      sanitizeDescription(
        "<h1>A</h1><h2>B</h2><h3>C</h3><h4>D</h4><h5>E</h5><h6>F</h6>",
      ),
    ).toBe("<h2>A</h2><h3>B</h3><h4>C</h4><h5>D</h5><h6>E</h6><h6>F</h6>")
  })

  /*
    A KÉT MÉRT TERMÉK LEÍRÁSÁNAK SZERKEZETE (kártya 4ea3d5cf, 8a743a38; SKU reefelixir60 és reefelixir120, a 2026-09-09-i UNAS-
    kivonatból, a címek rövidítve): a rövid mező H1 + öt H3, a hosszú mező négy H3. A H1 H2 lesz, a H3-ak H4-ek; H1 nem marad.
  */
  it("a Reef Elixir rövid és hosszú leírása: nincs h1, h2 és h4-ek, a sorrend megmarad", () => {
    const rovid =
      "<h1>REEF ELIXIR: THE ULTIMATE CORAL BOOSTER</h1><p>a</p>" +
      "<h3>Előnyök</h3><h3>Használati irányelvek</h3><h3>Emlékeztetők</h3><h3>Adagolás</h3><h3>Záró megjegyzések</h3>"
    const hosszu =
      "<h3>Használati irányelvek</h3><h3>Emlékeztetők</h3><h3>Adagolás</h3><h3>Záró megjegyzések</h3>"
    const szintek = (html: string) =>
      ((sanitizeDescription(html) ?? "").match(/<h[1-6]\b/gi) ?? []).map(
        (tag) => tag.slice(1).toLowerCase(),
      )
    expect(szintek(rovid)).toEqual(["h2", "h4", "h4", "h4", "h4", "h4"])
    expect(szintek(hosszu)).toEqual(["h4", "h4", "h4", "h4"])
    expect(sanitizeDescription(rovid) ?? "").not.toMatch(/<h1/i)
  })

  it("nagybetűs és attribútumos h1 sem marad h1, a stílusa megmarad", () => {
    const ki = sanitizeDescription(
      '<H1 style="text-align:center" class="cim">Nagy cím</H1><p>szöveg</p>',
    )
    expect(ki).not.toMatch(/<h1/i)
    expect(ki).toContain('<h2 style="text-align:center">Nagy cím</h2>')
  })
})

/**
 * MI PIROSÍT: a leírásból egy `class` a lapra jut (a kirakat saját segédosztályait érné el); a bolt saját hosztjára mutató kép
 * bármilyen írásmóddal bennmarad; vagy a háttér, illetve a gyártó hosztján álló kép elveszik.
 */
describe("leírás-tisztítás: a kinézet és a képek forrása a miénk", () => {
  afterEach(() => vi.unstubAllEnvs())

  it("osztály egyetlen elemen sem marad", () => {
    const ki = sanitizeDescription(
      '<div class="attr-label"><p class="a b">szöveg</p><a class="c" href="https://x.hu/">link</a><table class="mytable"><tr class="d"><td class="e">cella</td></tr></table></div>',
    )
    expect(ki).toContain("cella")
    expect(ki).not.toMatch(/class=/i)
  })

  it.each([
    "/hu/kosar",
    "hu/kosar",
    "/\t/bolt.example/a.png",
    "\\\\bolt.example\\a.png",
    "//bolt.example/a.png",
    "https://bolt.example/a.png",
    "HTTPS://BOLT.example/a.png",
    "https:/a.png",
    "https://valaki@bolt.example/a.png",
    // unreadable: we cannot say it is not ours
    "https://[bolt.example/a.png",
  ])("a bolt saját címe nem kép: %s", (src) => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://bolt.example")
    const ki = sanitizeDescription(`<p>szöveg</p><img alt="x" src="${src}">`)
    expect(ki).toBe("<p>szöveg</p>")
  })

  it.each([
    "https://hatter.bolt.example/static/a.webp",
    "//gyarto.example/a.jpg",
    "http://gyarto.example/a.jpg",
  ])("a háttér és a gyártó képe marad: %s", (src) => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://bolt.example")
    expect(sanitizeDescription(`<img src="${src}">`)).toContain(`src="${src}"`)
  })
})

/**
 * A SAJÁT BOLT LINKJE (kártya 838f5567). A `rel` az egyetlen, ami változik: hogy
 * egy link megmarad-e, arról ugyanaz dönt, mint eddig.
 *
 * MI PIROSÍT: a saját útra vagy a bolt saját hosztjára `nofollow` kerül; vagy
 * egy idegen, hasonló vagy kétséges cím elveszti a `noopener noreferrer
 * nofollow` értéket.
 */
describe("leírás-tisztítás: a saját bolt linkje", () => {
  const IDEGEN = "noopener noreferrer nofollow"

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://shop.example.hu")
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  /** A megmaradt link `rel`-je; `null`, ha nincs rajta. */
  const relje = (href: string, egyeb = "") => {
    const doboz = document.createElement("div")
    doboz.innerHTML =
      sanitizeDescription(`<p><a href="${href}"${egyeb}>link</a></p>`) ?? ""
    const link = doboz.querySelector("a")
    expect(link, href).not.toBeNull()
    return link!.getAttribute("rel")
  }

  it("a bolti útvonal és a bolt saját hosztja nem kap rel-t", () => {
    for (const href of [
      "/",
      "/hu/termek/reef-elixir",
      "/hu/kategoria/sok#tetejere",
      "https://shop.example.hu",
      "https://shop.example.hu/hu/termek/reef-elixir?v=2",
      "HTTPS://SHOP.EXAMPLE.HU/hu",
      "http://shop.example.hu/hu",
      "https://shop.example.hu:443/hu",
    ])
      expect(relje(href), href).toBeNull()
  })

  it("a saját link a forrásban írt rel-t sem tartja meg, a többi attribútum marad", () => {
    expect(relje("/hu/termek/x", ' rel="nofollow sponsored"')).toBeNull()
    expect(
      sanitizeDescription(
        '<p><a href="/hu/termek/x" title="X" target="_blank">x</a></p>',
      ),
    ).toBe('<p><a href="/hu/termek/x" title="X" target="_blank">x</a></p>')
  })

  it("a szűrt listára mutató saját link nofollow marad (a szűrő-linkek boltszintű szabálya)", () => {
    expect(relje("/hu/store?marka=pcol_1")).toBe("nofollow")
    expect(relje("https://shop.example.hu/hu/search?q=hanna")).toBe("nofollow")
  })

  it("minden más megtartja a noopener noreferrer nofollow értéket", () => {
    for (const href of [
      // idegen és hasonló hoszt
      "https://example.com/hu/termek/x",
      "https://shop.example.hu.evil.com/",
      "https://evilshop.example.hu/",
      "https://www.shop.example.hu/",
      "https://example.hu/",
      "https://shop.example.hu./",
      "https://shop.example.hu:8443/",
      "https://evil.com/https://shop.example.hu/",
      "https://evil.com/?u=//shop.example.hu",
      // protokoll-relatív, a saját hosztra is
      "//evil.com/x",
      "//shop.example.hu/x",
      // felhasználó-adat a hoszt előtt
      "https://shop.example.hu@evil.com/",
      "https://evil.com@shop.example.hu/",
      "https://a:b@shop.example.hu/",
      // backslash és térköz: a böngésző mást olvashat ki belőlük
      "/\\evil.com",
      "\\\\evil.com",
      "https://shop.example.hu\\@evil.com/",
      "https:/\\evil.com/",
      "/&#9;/evil.com",
      "/&#10;/evil.com",
      "/ x",
      " /hu",
      // nem útvonal és nem értelmezhető cím
      "hu/termek/x",
      "#resz",
      "?v=2",
      "https://",
      "https://[rossz/",
      "https:shop.example.hu",
    ])
      expect(relje(href), JSON.stringify(href)).toBe(IDEGEN)
  })

  it("ha a bolt címe nincs beállítva, csak az útvonal saját", () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "")
    expect(relje("/hu/termek/x")).toBeNull()
    expect(relje("https://shop.example.hu/hu")).toBe(IDEGEN)
  })
})
