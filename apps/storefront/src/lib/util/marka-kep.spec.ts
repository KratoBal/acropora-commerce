import { describe, expect, it } from "vitest"

import {
  heroFokuszJelzovel,
  logoJelzovel,
  markaHero,
  markaKepCim,
  markaLogo,
} from "./marka-kep"

const HATTER = "https://commerce.example"

/**
 * A MARKAOLDAL KEPEI (card 15b5ad54; barracuda on #1084). MI PIROSIT: ha egy srcset-alaku ertek ("a.jpg 1x, https://idegen/p.gif 2x") atmenne (a bongeszo ketto jeloltnek olvassa, a masodik idegen hoszt); ha az idegen hoszt, a masik port,
 * az http, a /static/ utan dot-dot, vagy egy sorvege atmenne; ha nem a NORMALIZALT cim jonne vissza; ha a hatter hianya (rossz beallitas) mindent elfogadna.
 */
describe("markaKepCim", () => {
  it("gives the normalised address of one of the shop's own pictures", () => {
    expect(markaKepCim("https://commerce.example/static/a.jpg", HATTER)).toBe(
      "https://commerce.example/static/a.jpg",
    )
    expect(
      markaKepCim("https://commerce.example/static/x/../a.jpg", HATTER),
    ).toBe("https://commerce.example/static/a.jpg")
    expect(markaKepCim("https://COMMERCE.example/static/a.jpg", HATTER)).toBe(
      "https://commerce.example/static/a.jpg",
    )
  })

  it("a srcset-shaped value is refused whole, and so is any whitespace", () => {
    for (const rossz of [
      "https://commerce.example/static/a.jpg 1x, https://evil.example/p.gif 2x",
      "https://commerce.example/static/a.jpg\n",
      " https://commerce.example/static/a.jpg",
      "https://commerce.example/static/a b.jpg",
    ])
      expect(markaKepCim(rossz, HATTER), rossz).toBeNull()
  })

  it("a comma WITHOUT whitespace is part of the path (one token in a srcset too): it stays on the shop's origin", () => {
    const ki = markaKepCim(
      "https://commerce.example/static/a.jpg,https://evil.example/p.gif",
      HATTER,
    )
    expect(ki).not.toBeNull()
    expect(new URL(ki!).origin).toBe("https://commerce.example")
  })

  it("refuses a foreign host, another port, http, a path outside /static/ (also by dot-dot), a missing or non-text value", () => {
    for (const rossz of [
      "https://img.evil.example/static/a.jpg",
      "https://commerce.example:8443/static/a.jpg",
      "http://commerce.example/static/a.jpg",
      "https://commerce.example/admin/a.jpg",
      "https://commerce.example/static/../admin/a.jpg",
      "https://commerce.example/static/%2e%2e/admin/a.jpg",
      "https://commerce.example/staticx/a.jpg",
      "javascript:alert(1)",
      "data:image/png;base64,AAAA",
      "",
      null,
      undefined,
      5,
    ])
      expect(markaKepCim(rossz, HATTER), String(rossz)).toBeNull()
  })

  it("without a usable shop address nothing passes (a wrong setting never opens the door)", () => {
    expect(
      markaKepCim("https://commerce.example/static/a.jpg", undefined),
    ).toBeNull()
    expect(markaKepCim("https://commerce.example/static/a.jpg", "")).toBeNull()
    expect(
      markaKepCim(
        "https://commerce.example/static/a.jpg",
        "http://commerce.example",
      ),
    ).toBeNull()
  })
})

/**
 * A VILAGOS LOGO JELZOJE (kartya d42025e2). MI PIROSIT: ha a `#logo-vilagos` jelzo a kepcimben maradna; ha mas vagy ures fragmens vilagosnak szamitana; ha a jelzo egy
 * idegen cimen vagy /static/ kivuli uton kaput nyitna (a jelzo a normalizalas UTAN sem enged at semmit); ha a jelzo nelkuli logo valtozna.
 */
describe("markaLogo", () => {
  it("separates the flag from the address", () => {
    expect(logoJelzovel("https://a/static/x.png#logo-vilagos")).toEqual({
      cim: "https://a/static/x.png",
      vilagos: true,
    })
    expect(logoJelzovel("https://a/static/x.png#masik")).toEqual({
      cim: "https://a/static/x.png",
      vilagos: false,
    })
    expect(logoJelzovel("https://a/static/x.png#")).toEqual({
      cim: "https://a/static/x.png",
      vilagos: false,
    })
    expect(logoJelzovel("https://a/static/x.png")).toEqual({
      cim: "https://a/static/x.png",
      vilagos: false,
    })
  })

  it("gives the shop's own, flag-free address and the flag; a foreign or non-static address is refused whatever the flag says", () => {
    expect(markaLogo(`${HATTER}/static/x.png#logo-vilagos`, HATTER)).toEqual({
      src: `${HATTER}/static/x.png`,
      vilagos: true,
    })
    expect(markaLogo(`${HATTER}/static/x.png`, HATTER)).toEqual({
      src: `${HATTER}/static/x.png`,
      vilagos: false,
    })
    expect(
      markaLogo("https://evil.example/static/x.png#logo-vilagos", HATTER),
    ).toBeNull()
    expect(markaLogo(`${HATTER}/other/x.png#logo-vilagos`, HATTER)).toBeNull()
    expect(markaLogo(null, HATTER)).toBeNull()
    expect(markaLogo(undefined, HATTER)).toBeNull()
  })
})

/**
 * A HERO-KEP FOKUSZA (acrobot 77940; OS #3637). MI PIROSIT: ha a jelzo a kep cimeben marad (az `<img src>` hordozna); ha egy 100 feletti, tort, elojeles vagy elgepelt jelzo fokuszt adna; ha a jelzo nem szam; ha egy
 * masik fragmens (`#logo-vilagos`) fokusznak szamitana; ha a jelzo megkerulne a bolt-sajat-kep ellenorzest (idegen host jelzovel is nem kep); ha a hatar (0 es 100) kiesne.
 */
describe("heroFokuszJelzovel / markaHero", () => {
  const KEP = "https://commerce.example/static/hero.jpg"

  it("reads the flag at the end of the address, and nothing else", () => {
    expect(heroFokuszJelzovel(KEP)).toEqual({ cim: KEP, fokusz: null })
    expect(heroFokuszJelzovel(`${KEP}#fokusz-70`)).toEqual({
      cim: KEP,
      fokusz: 70,
    })
    expect(heroFokuszJelzovel(`${KEP}#fokusz-0`)).toEqual({
      cim: KEP,
      fokusz: 0,
    })
    expect(heroFokuszJelzovel(`${KEP}#fokusz-100`)).toEqual({
      cim: KEP,
      fokusz: 100,
    })
    for (const rossz of [
      "#fokusz-101",
      "#fokusz-1000",
      "#fokusz--5",
      "#fokusz-7.5",
      "#fokus-70",
      "#fokusz-",
      "#fokusz-70x",
      "#logo-vilagos",
      "#",
    ])
      expect(heroFokuszJelzovel(`${KEP}${rossz}`)).toEqual({
        cim: KEP,
        fokusz: null,
      })
  })

  it("the hero picture is the shop's own, without the flag, with the focus", () => {
    expect(markaHero(`${KEP}#fokusz-70`, "https://commerce.example")).toEqual({
      src: KEP,
      fokusz: 70,
    })
    expect(markaHero(KEP, "https://commerce.example")).toEqual({
      src: KEP,
      fokusz: null,
    })
    // a foreign host with a flag is no picture, a flag on a wrong path neither
    expect(
      markaHero(
        "https://idegen.example/static/h.jpg#fokusz-70",
        "https://commerce.example",
      ),
    ).toBeNull()
    expect(
      markaHero(
        "https://commerce.example/x/h.jpg#fokusz-70",
        "https://commerce.example",
      ),
    ).toBeNull()
    expect(markaHero(undefined, "https://commerce.example")).toBeNull()
    expect(
      markaHero(`${KEP} 2x#fokusz-70`, "https://commerce.example"),
    ).toBeNull()
  })
})
