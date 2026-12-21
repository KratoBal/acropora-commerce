import { describe, expect, it } from "vitest"

import {
  fizetesCanonical,
  fooldalCanonical,
  jogiCanonical,
  kepesTajekoztatoCanonical,
  markaCanonical,
  storeCanonical,
  szallitasCanonical,
  termeklapCanonical,
  tartalmiOldalCanonical,
  tudastarCanonical,
  tudastarCikkCanonical,
} from "./lap-canonical"

/**
 * A TERMEKLAP KANONIKUS CIME.
 *
 * A leglenyegesebb allitas nem az, hogy jo utat epit, hanem hogy NEM DEKODOL.
 * A lap `generateMetadata` fuggvenyeben ott all egy dekodolt `handle` valtozo
 * is (az API-hivashoz kell), es a kezenfekvo hiba azt atadni ide. Egy URL-be a
 * KODOLT alak valo.
 */
describe("termeklap kanonikus cime", () => {
  it("a lap valodi utjat adja, orszagkoddal es a products szegmenssel", () => {
    expect(termeklapCanonical("hu", "nyos-quantum-220-eq-okos-lehabzo")).toBe(
      "/hu/termek/nyos-quantum-220-eq-okos-lehabzo",
    )
  })

  /**
   * EZ AZ AZ ALLITAS, AMI A HIBAT MEGFOGJA. Valodi handle a stage boltbol.
   * Ha valaki dekodolast tesz a fuggvenybe, ez pirosodik -- es ugyanaz a hiba
   * jonne vissza, amit a ketszeres kodolas javitasa (2026-09-07) megszuntetett.
   */
  it("a kodolt handle-t VALTOZATLANUL hagyja, nem dekodolja", () => {
    const kodolt =
      "nyos-reef-putty-200g-k%C3%A9tkomponens%C5%B1-korall-ragaszt%C3%B3-fekete"

    const cim = termeklapCanonical("hu", kodolt)

    expect(cim).toBe(`/hu/termek/${kodolt}`)
    expect(cim).not.toContain("kétkomponensű")
  })
})

/**
 * A STORE-LAP KANONIKUS CIME.
 *
 * A negy query-parameterbol EGY marad benne (`page`), harom kimarad. Ezert a
 * keszlet nagyobb resze a KIMARADAST meri: egy allitas-halmaz, ami csak azt
 * nezi, hogy a lapszam bekerul, ugyanugy zold lenne egy olyan fuggvenyre, ami
 * MINDEN parametert atenged -- vagyis a cim letezeset merne, nem a szuresét.
 */
describe("store-lap kanonikus cime", () => {
  it("parameter nelkul a csupasz store-lapra mutat", () => {
    expect(storeCanonical("hu")).toBe("/hu/store")
  })

  it("a masodik lap SAJAT MAGARA mutat, nem az elsore", () => {
    expect(storeCanonical("hu", 2)).toBe("/hu/store?page=2")
  })

  /**
   * AZ ELSO LAP KET ALAKBAN ERKEZHET (parameter nelkul es `?page=1`-kent), es a
   * kettonek UGYANAZT a kanonikus cimet kell adnia -- kulonben epp a
   * duplikatumot hoznank letre, amit meg akarunk szuntetni.
   */
  it("az elso lap ket alakja ugyanoda mutat", () => {
    expect(storeCanonical("hu", 1)).toBe(storeCanonical("hu"))
  })

  it("hianyzo lapszamnal nem tesz oda ures parametert", () => {
    const cim = storeCanonical("hu", null)

    expect(cim).toBe("/hu/store")
    expect(cim).not.toContain("?")
  })
})

/**
 * A FOOLDAL KANONIKUS CIME.
 *
 * A fuggveny egy sor, es epp ezert kell vigyazni azzal, MIT allitunk rola: egy
 * allitas, ami csak annyit nez, hogy "/hu"-t ad, ugyanugy zold lenne egy
 * BEEGETETT "/hu"-ra is -- es akkor egy masodik orszag fooldala a magyarra
 * mutatna kanonikusan. A keszlet ezert nem a helyes kimenetet meri, hanem a
 * harom hibat, ami elofordulhat rajta.
 */
describe("fooldal kanonikus cime", () => {
  it("az orszagkod gyokerere mutat", () => {
    expect(fooldalCanonical("hu")).toBe("/hu")
  })

  /**
   * EZ AZ AZ ALLITAS, AMI A BEEGETETT ORSZAGKODOT MEGFOGJA. Egy fuggveny, ami
   * mindig "/hu"-t ad, az elso allitason atmegy, ezen nem.
   */
  it("KOVETI az orszagkodot, nem egy beegetett erteket ad", () => {
    expect(fooldalCanonical("de")).toBe("/de")
    expect(fooldalCanonical("de")).not.toBe(fooldalCanonical("hu"))
  })

  /**
   * A ZARO PER-JEL NEM KOZOMBOS. A stage bolton merve (2026-09-10): a `/hu/`
   * alak 200-at ad, de EGY ATIRANYITAS utan. Egy canonical, ami atiranyito
   * cimre mutat, epp azt a lepest teszi be, amit el akarunk kerulni.
   */
  it("nem tesz zaro per-jelet a cim vegere", () => {
    expect(fooldalCanonical("hu")).not.toMatch(/\/$/)
  })

  /**
   * A FUNKCIO EGYETLEN OKA a kovetesi parameteres cimek osszevonasa
   * (`?fbclid=`, `?gclid=`, `?utm_source=`). Ha a kimenetben barmikor
   * megjelenne egy query-resz, a lap sajat maga duplikatumat allitana.
   */
  it("soha nem visz query-parametert", () => {
    expect(fooldalCanonical("hu")).not.toContain("?")
  })
})

/**
 * A MARKAOLDAL KANONIKUS CIME (SEO P0 PR 11, G2). MI PIROSITJA: ha a cim a
 * regi `/collections/` utra mutatna, vagy dekodolna a handle-t.
 */
describe("markaoldal kanonikus cime", () => {
  it("a /marka/ alatt all, orszagkoddal, a kodolt handle valtozatlan", () => {
    expect(markaCanonical("hu", "aquaforest")).toBe("/hu/marka/aquaforest")
    expect(markaCanonical("hu", "r%C3%B6vid")).toBe("/hu/marka/r%C3%B6vid")
  })
})

/** A lábléc három saját oldala (commerce-audit-p1): országkóddal, kódolás nélkül. */
describe("a lábléc saját oldalainak kanonikus címe", () => {
  it("országkóddal és a saját szegmenssel áll", () => {
    expect(szallitasCanonical("hu")).toBe("/hu/szallitas")
    expect(fizetesCanonical("hu")).toBe("/hu/fizetes")
    expect(kepesTajekoztatoCanonical("hu")).toBe("/hu/jogi/kepes-tajekoztato")
  })
})

/** A Tudástár és a tartalmi oldalak (d99794b8): országkóddal, a handle változatlanul; query-részt nem visznek. */
describe("a Tudástár és a tartalmi oldalak kanonikus címe", () => {
  it("a lista, a cikk és az állandó oldal a saját szegmensén áll", () => {
    expect(tudastarCanonical("hu")).toBe("/hu/tudastar")
    expect(tudastarCikkCanonical("hu", "vizcsere-hogyan-csinaljam")).toBe(
      "/hu/tudastar/vizcsere-hogyan-csinaljam",
    )
    expect(tartalmiOldalCanonical("hu", "rolunk")).toBe("/hu/rolunk")
  })
})

describe("jogi dokumentum kanonikus cime", () => {
  it("az orszagkod es a slug szerint a sajat lapra mutat", () => {
    expect(jogiCanonical("hu", "aszf")).toBe("/hu/jogi/aszf")
    expect(jogiCanonical("en", "adatkezeles")).toBe("/en/jogi/adatkezeles")
  })
})
