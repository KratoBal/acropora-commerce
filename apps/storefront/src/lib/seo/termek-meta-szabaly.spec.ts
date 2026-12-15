import { describe, expect, it } from "vitest"

import tesztesetek from "./__fixtures__/termek-meta-tesztesetek.json"
import { termekLeiras } from "./oldal-metaadat"
import {
  CIM_MAX,
  keziCimTulHosszu,
  LEIRAS_MAX,
  termekCim,
  termekFejNev,
  termekMetaLeiras,
} from "./termek-meta-szabaly"

const SZEMELYES = "Csak személyes átvétel."
const meta = (html: string | null, nev = "Teszt termék") =>
  termekMetaLeiras(html, termekFejNev(nev), SZEMELYES)

type Eset = {
  id: string
  bemenet_nev: string
  bemenet_rovid_leiras_html: string
  varat_cim: string
  varat_leiras: string | null
}

/**
 * A TERMEKOLDAL CIME ES META LEIRASA (Korall spec v2, acrobot 73665). MI PIROSIT: ha a cim 60, a leiras 155 karakter fole megy; ha az elo allat leirasa a gondozasi tablazat szovege (a sor megleten all, nem az erteken); ha a leiras
 * a ragasztott veget (", Acropora"), a "kettospont-pont" hibat vagy a cimke utani szokoz hianyat hordozza; ha a nev tagje a cimsorba kerul; ha a vagas a mennyiseget elveszti, felbevag egy emojit vagy ures cimet ad; ha a kezi cim vagasra kerul.
 * A 14 teszteset Korall referencia-megvalositasanak futasabol jon (`__fixtures__/termek-meta-tesztesetek.json`), a tobbi barracuda 73660 szelso esete.
 */
describe("a termekoldal cime es meta leirasa (Korall spec v2)", () => {
  const esetek = tesztesetek as Eset[]

  it("has the 14 cases of the specification", () => {
    expect(esetek).toHaveLength(14)
  })

  for (const e of esetek) {
    it(`${e.id}: the title and the description are the specified ones`, () => {
      const cim = termekCim({ title: e.bemenet_nev })
      expect(cim).toBe(e.varat_cim)
      expect(cim.length).toBeLessThanOrEqual(CIM_MAX)
      const leiras = termekMetaLeiras(
        e.bemenet_rovid_leiras_html,
        termekFejNev(e.bemenet_nev),
        SZEMELYES,
      )
      expect(leiras).toBe(e.varat_leiras === null ? null : e.varat_leiras)
      if (leiras) {
        expect(leiras.length).toBeLessThanOrEqual(LEIRAS_MAX)
        expect(leiras).not.toMatch(/, Acropora|Tudományos név:|Magyar neve:/)
      }
    })
  }

  it("two different products never share a title in the case set", () => {
    const cimek = esetek
      .filter((e) => e.bemenet_nev !== "Teszt termék")
      .map((e) => termekCim({ title: e.bemenet_nev }))
    expect(new Set(cimek).size).toBe(cimek.length)
  })

  // ---- barracuda 73660: a het lelet ----
  it("a block end after a colon does not leave a colon-dot (the 'OEP 1200:.' find)", () => {
    const l = meta(
      "<p>Ocean Eco Pump OEP 1200:</p><p>Teljesítmény: 1200 l/h.</p>",
      "Ocean Eco Pump OEP 1200",
    )
    expect(l).toBe("Ocean Eco Pump OEP 1200: Teljesítmény: 1200 l/h.")
    expect(l).not.toContain(":.")
  })

  it("an empty or missing name gives the shop's name alone, never ' | Acropora'", () => {
    for (const nev of ["", "   ", null, undefined])
      expect(termekCim({ title: nev })).toBe("Acropora")
  })

  it("an all-parenthetical long name falls back to the word-boundary cut of the name", () => {
    const nev =
      "(Új) (Akció) (Limitált kiadás) (Téli kollekció) (Nagy választék)"
    const cim = termekCim({ title: nev })
    expect(cim.startsWith(" |")).toBe(false)
    expect(cim.length).toBeLessThanOrEqual(CIM_MAX)
    expect(cim).toContain("(Új)")
  })

  it("the all-caps label keeps the space after its colon", () => {
    expect(meta("<p>ÖSSZETEVŐK: VÍZ.</p>", "Összetevők")).toBe(
      "Összetevők: VÍZ.",
    )
  })

  it("a tag in the name never reaches the title", () => {
    const cim = termekCim({
      title: "<b>Teszt</b> termék <script>x</script> nagyon",
    })
    expect(cim).not.toMatch(/<[^>]*>/)
    expect(cim).toContain("Teszt termék")
  })

  it("a live-animal sheet with an EMPTY scientific name still gets the sentence, not the table text", () => {
    const html =
      "<table><tr><td>Tudományos név:</td><td></td></tr><tr><td>Magyar neve:</td><td>Smaragd tarisznyarák</td></tr><tr><td>Tartása:</td><td>Könnyű, igénytelen, alacsony karbantartást igényel.</td></tr></table>"
    const l = meta(html, "Mithrax sculptus sp. smaragd tarisznyarák")
    expect(l).toBe(
      `Smaragd tarisznyarák: könnyű, igénytelen, alacsony karbantartást igényel. ${SZEMELYES}`,
    )
    expect(l).not.toMatch(/Tudományos név/)
  })

  it("a long name without spaces is cut hard, and an emoji at the cut is never split", () => {
    const hosszu = termekCim({ title: "Supercali".repeat(8) })
    expect(hosszu.length).toBeLessThanOrEqual(CIM_MAX)
    const emoji = termekFejNev("A".repeat(48) + "😀😀😀")
    expect(emoji.length).toBeLessThanOrEqual(49)
    // a cut name never ends in a lone high surrogate
    expect(emoji).not.toMatch(/[\ud800-\udbff]$/)
    expect(emoji).toBe(emoji.normalize())
  })

  // ---- a kezi cim ----
  it("a manual seo_title wins, uncut, and a test flags it above 60", () => {
    const hosszu =
      "Ez egy kézzel megadott, nagyon hosszú SEO cím, ami szándékosan 60 fölé megy"
    expect(hosszu.length).toBeGreaterThan(CIM_MAX)
    expect(termekCim({ title: "Név", metadata: { seo_title: hosszu } })).toBe(
      hosszu,
    )
    expect(keziCimTulHosszu({ seo_title: hosszu })).toBe(true)
    expect(keziCimTulHosszu({ seo_title: "Rövid cím" })).toBe(false)
    expect(keziCimTulHosszu({})).toBe(false)
    expect(keziCimTulHosszu(null)).toBe(false)
  })

  it("an empty or non-text seo_title is ignored", () => {
    for (const k of ["", "  ", 5, null])
      expect(termekCim({ title: "Név", metadata: { seo_title: k } })).toBe(
        "Név | Acropora",
      )
  })

  // ---- a lanc ----
  it("the description chain: manual seo_description, then the short description by the rule, then the full one, then the template", () => {
    const tabla =
      "<table><tr><td>Tudományos név:</td><td>Nassarius vibex</td></tr><tr><td>Magyar neve:</td><td>Talajforgató csiga</td></tr><tr><td>Tartása:</td><td>Könnyű, igénytelen, alacsony karbantartást igényel.</td></tr></table>"
    const alap = {
      title: "Nassarius vibex (Talajforgató csiga)",
      description: "<p>Teljes leírás.</p>",
    }
    expect(
      termekLeiras({
        ...alap,
        metadata: {
          seo_description: "Kézi leírás.",
          unas_short_description: tabla,
        },
      }),
    ).toBe("Kézi leírás.")
    expect(
      termekLeiras({ ...alap, metadata: { unas_short_description: tabla } }),
    ).toBe(
      `Talajforgató csiga (Nassarius vibex): könnyű, igénytelen, alacsony karbantartást igényel. ${SZEMELYES}`,
    )
    expect(
      termekLeiras({ ...alap, metadata: { unas_short_description: "" } }),
    ).toBe("Teljes leírás.")
    expect(termekLeiras({ title: "Név", metadata: {} })).toContain("Név")
  })

  it("the English route says the pick-up sentence in English", () => {
    const tabla =
      "<table><tr><td>Tudományos név:</td><td>Nassarius vibex</td></tr><tr><td>Magyar neve:</td><td>Talajforgató csiga</td></tr></table>"
    expect(
      termekLeiras(
        {
          title: "Nassarius vibex (Talajforgató csiga)",
          metadata: { unas_short_description: tabla },
        },
        "en",
      ),
    ).toBe("Talajforgató csiga (Nassarius vibex): Pick-up in store only.")
  })

  // ---- az elo allat gondozasi mondata es a tartalek (acrobot 73718, Korall 73693) ----
  const tabla = (tartasa: string, tarsithato?: string) =>
    `<table><tr><td>Tudományos név:</td><td>Nassarius vibex</td></tr><tr><td>Magyar neve:</td><td>Talajforgató csiga</td></tr><tr><td>Tartása:</td><td>${tartasa}</td></tr>${
      tarsithato === undefined
        ? ""
        : `<tr><td>Társíthatóság:</td><td>${tarsithato}</td></tr>`
    }</table>`
  const LEAD = "Talajforgató csiga (Nassarius vibex):"
  const kiir = (html: string) =>
    meta(html, "Nassarius vibex (Talajforgató csiga)")

  it("a usable first sentence of 'Tartása' (30 to 150 characters) is used as it is", () => {
    expect(
      kiir(
        tabla("Könnyű, igénytelen, alacsony karbantartást igényel.", "Békés."),
      ),
    ).toBe(
      `${LEAD} könnyű, igénytelen, alacsony karbantartást igényel. ${SZEMELYES}`,
    )
  })

  it("a SHORT first sentence gets the first sentence of 'Társíthatóság' joined, if together they are 30 to 150", () => {
    expect(
      kiir(
        tabla(
          "Közepesen nehéz.",
          "Más halakkal békés, de fajtársaival területvédő.",
        ),
      ),
    ).toBe(
      `${LEAD} közepesen nehéz. Más halakkal békés, de fajtársaival területvédő. ${SZEMELYES}`,
    )
    // együtt is rövid: nincs gondozási mondat
    expect(kiir(tabla("Könnyű.", "Békés."))).toBe(`${LEAD} ${SZEMELYES}`)
  })

  it("a LONG or EMPTY 'Tartása' is replaced by the first sentence of 'Társíthatóság' if that is usable, else dropped", () => {
    const hosszu = `${"Ez egy nagyon hosszú, a fajról nem szóló másolt bekezdés ".repeat(4)}vége.`
    const tars = "Más halakkal békés, de fajtársaival területvédő."
    expect(kiir(tabla(hosszu, tars))).toBe(
      `${LEAD} más halakkal békés, de fajtársaival területvédő. ${SZEMELYES}`,
    )
    expect(kiir(tabla("", tars))).toBe(
      `${LEAD} más halakkal békés, de fajtársaival területvédő. ${SZEMELYES}`,
    )
    expect(kiir(tabla(hosszu))).toBe(`${LEAD} ${SZEMELYES}`)
    expect(kiir(tabla("", "Békés."))).toBe(`${LEAD} ${SZEMELYES}`)
  })

  it("a genus initial is not a sentence end ('A C. vroliki ...' is one sentence)", () => {
    const l = kiir(
      tabla("A C. vroliki egy békés, könnyen tartható hal. Második mondat."),
    )
    expect(l).toContain("a C. vroliki egy békés, könnyen tartható hal.")
    expect(l).not.toContain("Második")
  })

  // ---- a megkulonbozteto resz megmarad (acrobot 73824; a teszt katalogus 47 utkozo csoportja 3-ra csokkent) ----
  const csoportok: string[][] = [
    [
      "Nyos Reef Putty 200g - kétkomponensű korall ragasztó - fekete",
      "Nyos Reef Putty 200g - kétkomponensű korall ragasztó - grafitszürke",
    ],
    [
      "Ecotech Marine Vectra - VL 2 11.500 l/h-s felnyomó szivattyú",
      "Ecotech Marine Vectra - VM 2 7500 l/h-s felnyomó szivattyú",
      "Ecotech Marine Vectra - VS 2 5300 l/h-s felnyomó szivattyú",
    ],
    [
      "OCEAN NUTRITION FORMULA TWO MARINE PELLETS - Granulált haleledel M-s 100GR",
      "OCEAN NUTRITION FORMULA TWO MARINE PELLETS - Granulált haleledel M-s 400gr",
      "OCEAN NUTRITION FORMULA TWO MARINE PELLETS - Granulált haleledel S-s 200GR",
    ],
    [
      "Triton Core7 Other Method Reef Supplements 3b 1000ml",
      "Triton Core7 Other Method Reef Supplements 3a 1000ml",
    ],
    [
      "Modern Reef - Nitri-Bac 250ml - magas koncentrátumú baktériumtörzs",
      "Modern Reef - Complete Reef Food 250ml - koralltáp complex",
    ],
    [
      "Maxspect Gyre 350 Cloud Edition - Standard - szimpla áramoltató",
      "Maxspect Gyre 350 Cloud Edition - Double - dupla áramoltató",
    ],
    [
      "Modern Reef ALL-IN-ONE Reef-Keeping System (RKS) 7.7x töménységű 4×5L - nyomelemkoncentrátum Ballinghoz",
      "Modern Reef ALL-IN-ONE Reef-Keeping System (RKS) 7.7x töménységű 4×2,5L - nyomelemkoncentrátum Ballinghoz",
    ],
    [
      "Fauna Marin - Garlic Essence - Fokhagyma-koncentrátum 100ml",
      "Fauna Marin - Bacto Reef Balls - baktériumkultúra 100ml",
    ],
    [
      "Mag-Float Feeding Clip - etető csipesz (Small/Long)",
      "Mag-Float Feeding Clip - etető csipesz (Large/Large+)",
    ],
  ]
  for (const csoport of csoportok)
    it(`the products ${csoport[0]!.slice(0, 24)}... keep distinct titles, within 60`, () => {
      const cimek = csoport.map((title) => termekCim({ title }))
      expect(new Set(cimek).size).toBe(cimek.length)
      for (const c of cimek) expect(c.length).toBeLessThanOrEqual(CIM_MAX)
    })

  it("the product name still leads: the variant token joins the head, it does not replace it", () => {
    expect(
      termekCim({
        title: "Nyos Reef Putty 200g - kétkomponensű korall ragasztó - fekete",
      }),
    ).toBe("Nyos Reef Putty fekete 200g | Acropora")
    expect(
      termekCim({
        title: "Triton Core7 Other Method Reef Supplements 3b 1000ml",
      }),
    ).toContain("Triton Core7")
  })
})
