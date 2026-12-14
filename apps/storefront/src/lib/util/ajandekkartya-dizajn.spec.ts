import { describe, expect, it } from "vitest"
import { kirakatDizajnok } from "./ajandekkartya-dizajn"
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
