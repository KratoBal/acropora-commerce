import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Marka } from "@lib/data/brands"

import { csempekBol, eloTenyek, MARKA_CSEMPE_MAX, sablonVan } from "./tiszta"

const marka = (over: Partial<Marka> = {}): Marka => ({
  name: "Aquaforest",
  handle: "aquaforest",
  description: null,
  intro: null,
  seo_title: null,
  meta_description: null,
  logo_url: null,
  website_url: null,
  updated_at: null,
  ...over,
})

/**
 * A MARKAOLDAL SABLON ADATAI (card 15b5ad54). MI PIROSIT: ha a sablon a sablon-mezo nelkuli markanal is megjelenne (a tobbi marka oldala valtozatlan marad); ha a gyenge szin onmagaban sablont keltene; ha a csempe a gyoker-kategoriaba
 * ("Termekek") vezetne; ha a szerkesztett kategoria-kep nem elozne meg a termekfotot; ha a link nem a markara szurne; ha egy kategoria ketszer kerulne be; ha a lista a korlatot atlepne.
 */
beforeEach(() => vi.stubEnv("NEXT_PUBLIC_MEDUSA_BACKEND_URL", "https://x.y"))

describe("sablonVan", () => {
  it("a brand with none of the template's fields keeps its page", () => {
    expect(sablonVan(marka())).toBe(false)
    expect(
      sablonVan(
        marka({ facts: [], gallery: [], tagline: "", accent_color: null }),
      ),
    ).toBe(false)
    // a weak colour is no template (the colour is dropped)
    expect(sablonVan(marka({ accent_color: "#ff9500" }))).toBe(false)
  })

  it("any one of them turns it on", () => {
    expect(sablonVan(marka({ accent_color: "#6b2f8f" }))).toBe(true)
    expect(
      sablonVan(marka({ hero_image_url: "https://x.y/static/h.jpg" })),
    ).toBe(true)
    expect(
      sablonVan(marka({ hero_image_mobile_url: "https://x.y/static/m.jpg" })),
    ).toBe(true)
    expect(sablonVan(marka({ tagline: "Egy mondat." }))).toBe(true)
    expect(sablonVan(marka({ facts: [{ value: "1", label: "a" }] }))).toBe(true)
    expect(
      sablonVan(
        marka({ gallery: [{ url: "https://x.y/static/g.jpg", alt: "a" }] }),
      ),
    ).toBe(true)
  })
})

const kat = (id: string, handle: string, szulo: string | null = "root") => ({
  id,
  name: handle.toUpperCase(),
  handle,
  parent_category_id: szulo,
  // a masodik szint: a szulo a gyoker (nincs sajat szuloje); a "mely" kategoriak szuloje maga is gyerek
  parent_category:
    szulo === null
      ? null
      : { parent_category_id: szulo === "root" ? null : "root" },
})

describe("csempekBol", () => {
  const termekek = [
    {
      thumbnail: "https://x.y/static/1.jpg",
      categories: [kat("c1", "nyomelemek"), kat("root", "termekek", null)],
    },
    {
      thumbnail: "https://x.y/static/2.jpg",
      categories: [kat("c1", "nyomelemek")],
    },
    {
      thumbnail: "https://x.y/static/3.jpg",
      categories: [kat("c2", "kimert")],
    },
    { thumbnail: null, categories: [kat("c3", "epites")] },
  ]

  it("one tile per non-root category, the busiest first, the link filtered to the brand", () => {
    const csempek = csempekBol(termekek, "pcol_1")
    expect(csempek.map((c) => c.id)).toEqual(["c1", "c3", "c2"])
    expect(csempek[0]).toMatchObject({
      nev: "NYOMELEMEK",
      handle: "nyomelemek",
      href: "/marka/pcol_1?kategoria=nyomelemek#termekek",
      teljesBetoltes: true,
      alkategoriak: [],
    })
    expect(csempek.some((c) => c.id === "root")).toBe(false)
  })

  it("the picture is the edited category picture, else the first product's photo, else none", () => {
    const csempek = csempekBol(termekek, "pcol_1", {
      kimert: "https://x.y/static/szerkesztett.jpg",
    })
    expect(csempek.find((c) => c.id === "c1")!.kep).toBe(
      "https://x.y/static/1.jpg",
    )
    expect(csempek.find((c) => c.id === "c2")!.kep).toBe(
      "https://x.y/static/szerkesztett.jpg",
    )
    expect(csempek.find((c) => c.id === "c3")!.kep).toBeNull()
  })

  it("an edited picture that is not the shop's own (foreign host, srcset-shaped) falls back to the product photo", () => {
    const csempek = csempekBol(termekek, "pcol_1", {
      nyomelemek: "https://evil.example/static/a.jpg",
      kimert: "https://x.y/static/a.jpg 1x, https://evil.example/p.gif 2x",
    })
    expect(csempek.find((c) => c.id === "c1")!.kep).toBe(
      "https://x.y/static/1.jpg",
    )
    expect(csempek.find((c) => c.id === "c2")!.kep).toBe(
      "https://x.y/static/3.jpg",
    )
  })

  it("only the SECOND level: the deep leaf categories of the chain are no tile", () => {
    const csempek = csempekBol(
      [
        {
          thumbnail: "https://x.y/static/1.jpg",
          categories: [
            kat("root", "termekek", null),
            kat("c1", "epites"),
            kat("c9", "ragasztok", "c1"),
          ],
        },
      ],
      "p",
    )
    expect(csempek.map((c) => c.id)).toEqual(["c1"])
  })

  it("is capped, and empty without categories", () => {
    const sok = Array.from({ length: 20 }, (_, i) => ({
      thumbnail: null,
      categories: [kat(`c${i}`, `k${i}`)],
    }))
    expect(csempekBol(sok, "p")).toHaveLength(MARKA_CSEMPE_MAX)
    expect(csempekBol([], "p")).toEqual([])
    expect(
      csempekBol([{ thumbnail: null }, { categories: null }], "p"),
    ).toEqual([])
  })
})

/*
  A TENYEK SAVJA AZ ELO TERMEKSZAMMAL (K22). MI PIROSIT: a "<szam> termék" teny a begepelt szamot tartja az elo helyett; egy MASIK teny ("1995 | alapitva",
  "Németország | származás") felulirodik; az ismeretlen darabszam (hiba) elveszi a tarolt szoveget; a teny cimkeje vagy sorrendje megvaltozik.
*/
describe("eloTenyek", () => {
  const tenyek = [
    { value: "Németország", label: "származás" },
    { value: "1995", label: "alapítva" },
    { value: "139 termék", label: "nálunk kapható" },
  ]
  it("csak a termekszam-tenyt irja felul, a sorrend es a cimkek maradnak", () => {
    expect(eloTenyek(tenyek, 138)).toEqual([
      { value: "Németország", label: "származás" },
      { value: "1995", label: "alapítva" },
      { value: "138 termék", label: "nálunk kapható" },
    ])
  })
  it("ismeretlen vagy ervenytelen darabszamnal a tarolt szoveg marad", () => {
    for (const db of [null, undefined, Number.NaN, -1])
      expect(eloTenyek(tenyek, db)).toEqual(tenyek)
  })
  it("az ekezet nelkuli alak is termekszam-teny; a nulla elhagyja a tenyt (nem 0 termék)", () => {
    expect(eloTenyek([{ value: "16 termek", label: "x" }], 5)[0]?.value).toBe(
      "5 termék",
    )
    expect(
      eloTenyek(
        [
          { value: "Lengyelország", label: "származás" },
          { value: "16 termék", label: "nálunk kapható" },
        ],
        0,
      ),
    ).toEqual([{ value: "Lengyelország", label: "származás" }])
  })

  it("ezres szamnal magyar tagolassal ir, mint a begepelt szovegek", () => {
    const ertek = eloTenyek([{ value: "900 termék", label: "x" }], 1234)[0]
      ?.value
    expect(ertek?.replace(/\s/g, " ")).toBe("1 234 termék")
  })

  it("nem termekszam-tenyt nem erint: szoveg a szam elott/utan, mas szo", () => {
    const masok = [
      { value: "tengeri akvarisztika", label: "fő termékcsalád" },
      { value: "Több mint 100 termék", label: "kínálat" },
      { value: "100 termékcsalád", label: "kínálat" },
    ]
    expect(eloTenyek(masok, 5)).toEqual(masok)
  })
  it("hianyzo tenylista ures listat ad", () => {
    expect(eloTenyek(undefined, 5)).toEqual([])
  })
})
