import { describe, expect, it } from "vitest"
import {
  ELONEZET_SOTETITES,
  elonezetSotetitesCss,
  kirakatDizajnok,
} from "./ajandekkartya-dizajn"
import { AJANDEKKARTYA_DIZAJNOK } from "./ajandekkartya-vasarlas"

/*
  A KIRAKAT DIZÁJN-LISTÁJA (fc2b3d19). MI PIROSÍT: üres webshop-listánál nem a próbakártyák állnak; az OS listájának sorrendje,
  azonosítója vagy nyelve elcsúszik; egy nem https és nem bolti képcím a lapra kerül; a kép nélküli dizájn szín nélkül marad.
*/
const t = (kulcs: string) => `forditott:${kulcs}`

describe("a kirakat dizájn-listája", () => {
  it("üres webshop-listánál a próbakártyák, lefordított névvel", () => {
    const lista = kirakatDizajnok([], "hu", t)
    expect(lista.map((d) => d.id)).toEqual(
      AJANDEKKARTYA_DIZAJNOK.map((d) => d.id),
    )
    expect(lista[0]).toEqual({
      id: AJANDEKKARTYA_DIZAJNOK[0]!.id,
      nev: `forditott:${AJANDEKKARTYA_DIZAJNOK[0]!.nev}`,
      kep: null,
      hatter: AJANDEKKARTYA_DIZAJNOK[0]!.hatter,
    })
  })

  it("az OS listája a webshop sorrendjében, a slug az azonosító, a név a vevő nyelvén", () => {
    const bolt = [
      {
        slug: "fenyo",
        name_hu: "Fenyő",
        name_en: "Pine",
        image_url: "https://cdn.example.test/fenyo.webp",
      },
      {
        slug: "hal",
        name_hu: "Hal",
        name_en: "Fish",
        image_url: "/static/hal.png",
      },
    ]
    expect(
      kirakatDizajnok(bolt, "hu", t).map((d) => [d.id, d.nev, d.kep]),
    ).toEqual([
      ["fenyo", "Fenyő", "https://cdn.example.test/fenyo.webp"],
      ["hal", "Hal", "/static/hal.png"],
    ])
    expect(kirakatDizajnok(bolt, "en", t).map((d) => d.nev)).toEqual([
      "Pine",
      "Fish",
    ])
  })

  it("kép nélkül vagy nem biztonságos képcímmel színes lap áll, a próbakártyák színei körbe", () => {
    const bolt = ["a", "b", "c", "d"].map((slug) => ({
      slug,
      name_hu: slug,
      name_en: slug,
      image_url: slug === "b" ? "javascript:alert(1)" : null,
    }))
    const lista = kirakatDizajnok(bolt, "hu", t)
    expect(lista.map((d) => d.kep)).toEqual([null, null, null, null])
    expect(lista.map((d) => d.hatter)).toEqual([
      AJANDEKKARTYA_DIZAJNOK[0]!.hatter,
      AJANDEKKARTYA_DIZAJNOK[1]!.hatter,
      AJANDEKKARTYA_DIZAJNOK[2]!.hatter,
      AJANDEKKARTYA_DIZAJNOK[0]!.hatter,
    ])
  })
})

/*
  AZ ELŐNÉZET SÖTÉTÍTÉSE. MI PIROSÍT: a fehér felirat vagy az összeg a TISZTA FEHÉR képen a WCAG-küszöb alá esik a saját sávjában
  (felirat 14px: 4,5:1, a kártya magasságának 5-20%-a; összeg 32px félkövér: 3:1, 70-95%), vagy a CSS nem a konstansból jön.
*/
const fedesItt = (y: number): number => {
  const i = ELONEZET_SOTETITES.findIndex(([hely]) => hely >= y)
  if (i <= 0) return ELONEZET_SOTETITES[0]![1]
  const [h0, f0] = ELONEZET_SOTETITES[i - 1]!
  const [h1, f1] = ELONEZET_SOTETITES[i]!
  return f0 + ((f1 - f0) * (y - h0)) / (h1 - h0)
}
const feherKontrasztFeheren = (fedes: number): number => {
  const c = 1 - fedes
  const l = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  return 1.05 / (l + 0.05)
}
const legrosszabb = (tol: number, ig: number): number =>
  Math.min(
    ...Array.from({ length: 51 }, (_, k) =>
      feherKontrasztFeheren(fedesItt(tol + ((ig - tol) * k) / 50)),
    ),
  )

describe("az előnézet sötétítése fehér képen", () => {
  it("a felirat sávja legalább 4,5:1, az összegé legalább 3:1", () => {
    expect(legrosszabb(0.05, 0.2)).toBeGreaterThanOrEqual(4.5)
    expect(legrosszabb(0.7, 0.95)).toBeGreaterThanOrEqual(3)
  })

  it("a CSS a konstans minden pontját viszi", () => {
    const css = elonezetSotetitesCss()
    for (const [hely, fedes] of ELONEZET_SOTETITES)
      expect(css).toContain(`rgba(0,0,0,${fedes}) ${hely * 100}%`)
  })
})
