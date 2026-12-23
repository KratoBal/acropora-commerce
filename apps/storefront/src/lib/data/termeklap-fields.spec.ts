import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  TERMEKLAP_ALAPMEZOK,
  TERMEKLAP_FIELDS,
  TERMEKLAP_MEZO_KATEGORIAK,
  TERMEKLAP_MEZO_METAADAT,
  TERMEKLAP_MEZO_MARKA,
} from "./termeklap-fields"

/**
 * A MEZOLISTA KET RESZE, KULON-KULON. Egyben allitva egyetlen elirasrol nem
 * derulne ki, MELYIK kepesseg veszett el vele -- pedig a ket resz ket kulon
 * dolgot tart eletben.
 */
describe("a termeklap mezoi", () => {
  it("a márkát (gyűjteményt) is lekéri a 192:57 felülcíméhez", () => {
    expect(TERMEKLAP_MEZO_MARKA).toBe("*collection")
    expect(TERMEKLAP_FIELDS).toContain(TERMEKLAP_MEZO_MARKA)
  })

  it("kéri a kategóriákat, mert abból dől el a sötét-világos váltó", () => {
    expect(TERMEKLAP_FIELDS).toContain(TERMEKLAP_MEZO_KATEGORIAK)
  })

  it("kéri a metaadatot, mert abban áll az egyedi példány jelzője", () => {
    expect(TERMEKLAP_FIELDS).toContain(TERMEKLAP_MEZO_METAADAT)
  })

  /**
   * ES A KATEGORIA-RESZ CSILLAGGAL ALL, NEM PLUSSZAL. Merve: a `+categories`
   * alak URES listat ad vissza, es akkor minden termek a muszaki vazat kapja.
   * A ket alak egyetlen karakterben ter el, es a hibas EGYIK teszten sem
   * bukna el a sztringen kivul.
   */
  it("a kategóriákat csillaggal kéri, nem plusszal", () => {
    expect(TERMEKLAP_FIELDS).not.toContain("+categories")
  })

  /**
   * ES A LISTPRODUCTS OT ALAPMEZOJE, EGYESEVEL NEVESITVE.
   *
   * A `fields` FELULIR, nem bovit: amint a lap sajat erteket ad at, a fuggveny
   * alapertelmezese eltunik. Ez egyszer mar megtortent, es MIND AZ OT mezot
   * elvitte -- kozottuk a szamolt arat, amiert a lapon egy MASODIK lekerdezes
   * all.
   *
   * A HIBA NEMA: egy mezo, amit senki nem ker, ugyanugy nez ki a valaszban,
   * mint egy mezo, ami ures. Ezert all itt allitas mind az otre, KULON-KULON:
   * egy teljes-sztring osszevetes csak annyit mondana, hogy "nem egyezik", ez
   * viszont megnevezi, MELYIK veszett el.
   */
  it.each(TERMEKLAP_ALAPMEZOK)("kéri a(z) %s mezőt is", (mezo) => {
    expect(TERMEKLAP_FIELDS).toContain(mezo)
  })

  /**
   * ISMERT POZITIV KONTROLL: a lista nem ures. Egy ures `it.each` NULLA tesztet
   * indit, es a futas ugyanugy zold -- vagyis a fenti allitas-csokor eltunhetne
   * anelkul, hogy barmi szolna.
   */
  it("az alapmező-lista nem üres", () => {
    expect(TERMEKLAP_ALAPMEZOK.length).toBe(5)
  })
})

/**
 * EGY LAP, EGY TERMEK-LEKERDEZES (kartya bcc3abed). A meta-adat es a torzs azonos lekerdezese egyszer megy ki; ha a ket mezolista
 * elter, a hatter ketszer dolgozik minden friss termeklapert. MI PIROSIT: a meta-adat mas listaval kerdez; a lista elejti azt, amit
 * csak a regi masodik es harmadik lekerdezes kert; a vasarlasi keret ujra maga kerdez.
 */
describe("egy termékoldal egyszer kéri le a terméket", () => {
  const olvas = (ut: string) => readFileSync(join(process.cwd(), ut), "utf-8")

  it("a meta-adat ugyanazt a mezőlistát adja át, mint a törzs", () => {
    const lap = olvas("src/app/[countryCode]/(main)/termek/[handle]/page.tsx")
    expect(lap).toContain("queryParams: { handle, fields: TERMEKLAP_FIELDS }")
  })

  it.each([
    "+variants.metadata",
    "+variants.manage_inventory",
    "+variants.allow_backorder",
  ])("kéri a(z) %s mezőt is", (mezo) => {
    expect(TERMEKLAP_FIELDS).toContain(mezo)
  })

  it("a vásárlási keret a lap termékét kapja, nem kérdez", () => {
    const keret = olvas(
      "src/modules/products/templates/vasarlas-keret/index.tsx",
    )
    expect(keret).toContain("<VasarlasProvider product={product}")
    expect(keret).not.toContain("listProducts")
  })
})

/**
 * ES HOGY A LAP TENYLEG EZT HASZNALJA.
 *
 * A lap szerver-komponens, jsdomban nem renderelheto, ezert a forrasat olvassuk
 * -- ugyanaz a hatar, mint a vaz tobbi allitasanal. Amit mer: MIT AD AT a lap,
 * nem azt, mi jon vissza a bolttol.
 *
 * MIERT KELL KULON: a konstans onmagaban helyes lehet ugy is, hogy a lap egy
 * BEIRT sztringet ad at mellette. Pontosan ez volt a hibas allapot: a lapon egy
 * `"*categories"` literal allt, es semmi nem tudott rola.
 */
describe("a termeklap a közös mezőlistát adja át", () => {
  const forras = readFileSync(
    // FE-7 3. resz: a lap torzse a kozos modulban all (alaplap es `_v` ut)
    join(process.cwd(), "src/modules/products/templates/termek-lap-torzs.tsx"),
    "utf-8",
  )

  /** ISMERT POZITIV KONTROLL: tenyleg a termeklapot olvastuk be. */
  it("a lap forrása olvasható, és ez tényleg a terméklap", () => {
    expect(forras).toContain("<ProductTemplate")
    expect(forras).toContain("listProducts")
  })

  it("a közös konstanst adja át, nem beírt szöveget", () => {
    expect(forras).toContain("fields: TERMEKLAP_FIELDS")
    expect(forras).not.toContain('fields: "*categories"')
  })
})
