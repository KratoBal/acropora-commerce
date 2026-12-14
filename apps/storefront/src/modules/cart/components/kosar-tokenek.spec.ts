import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

/**
 * 2026-11-02: A KOSAR A CSALAD `acr-` TOKENJEIRE ALLT (acrobot, task
 * commerce-kirakat-kosar). A keret mostantol `border-acr-line` (#e3e1dc, meleg
 * szurke), ami UGYANAZT a dontest viszi tovabb, amit a `--terv-keret-meleg`
 * vitt: a kosar keretei melegek, a hideg `--terv-keret` egyik komponensben
 * sem all. A pozitiv kontroll ezert a `border-acr-line`-t keresi; a tiltas
 * valtozatlan. Az alabbi szoveg a regi dontes tortenete.
 *
 * A KOSAR KERETEI MELEGEK -- MERVE, NEM IZLESBOL.
 *
 * A ket token egyetlen szamban ter el, es az a SZINEZET:
 *
 *   --terv-keret        oklch(0.88 0.005 250)   hideg
 *   --terv-keret-meleg  oklch(0.88 0.008 70)    meleg
 *
 * A KOSAR-TERVBOL kiolvasva (`exchange/design-balazs/tokenek-kosar.json`) a
 * keret-szinek mind meleg szinezetuek: 0.88/0.008/70 tizennegy elemen, plusz
 * 0.9, 0.85, 0.89, 0.78 es 0.82 ugyanazon a 70-es szinezeten. A hideg, 250-es
 * szinezetu keret a kosar tervlapjan EGYETLEN elemen sem fordul elo.
 *
 * === MIT VESZ EL EZ AZ ORZO, ES MIERT VALLALHATO ===
 *
 * Megtiltja a hideg keret-tokent a kosar komponenseiben. Mivel a kosar-tervben
 * nulla ilyen elem all, ez NEM vesz el semmit, amit a terv tamogat. Ha valaki
 * megis hideg keretet akar ide, ez pirosra valt, es akkor meg kell mondania,
 * mire hivatkozva -- ez a szandeka.
 *
 * (Nautilus jelezte a ket token osszekeveresenek veszelyet, 14462. Ket helyen
 * tenyleg a hideg allt. Nem hibazott es nem hasalt el semmi.)
 */

const KOSAR = join(process.cwd(), "src/modules/cart")

function forrasok(mappa: string): string[] {
  const talalt: string[] = []
  for (const nev of readdirSync(mappa)) {
    const ut = join(mappa, nev)
    if (statSync(ut).isDirectory()) {
      talalt.push(...forrasok(ut))
    } else if (/\.tsx?$/.test(nev) && !/\.spec\.tsx?$/.test(nev)) {
      talalt.push(ut)
    }
  }
  return talalt
}

describe("a kosár keret-tokenjei", () => {
  const fajlok = forrasok(KOSAR)

  /**
   * ISMERT POZITIV KONTROLL, ELOL, ES KET RESZBEN. Egy ures sopres ugyanugy
   * nezne ki, mint egy tiszta eredmeny -- ezert eloszor azt mutatjuk meg, hogy
   * a kereses TALAL fajlokat, ES hogy MEGTALALJA benne a meleg tokent.
   */
  it("a keresés tényleg lát fájlokat, és lát bennük token-hivatkozást", () => {
    expect(fajlok.length).toBeGreaterThanOrEqual(10)

    const melegek = fajlok.filter((f) =>
      readFileSync(f, "utf-8").includes("border-tk-line"),
    )
    expect(melegek.length).toBeGreaterThan(0)
  })

  it("egyetlen kosár-komponens sem használja a hideg keretet", () => {
    const hidegek = fajlok.filter((f) =>
      readFileSync(f, "utf-8").includes("var(--terv-keret)"),
    )

    expect(hidegek.map((f) => f.replace(KOSAR, ""))).toEqual([])
  })
})

/**
 * A KOSAR RACSA A MERT SZAMOKAT VISELI -- ES FIX SAVKENT, NEM ARANYKENT.
 *
 * Nautilus geometriai kinyerese a kosar tervlapjarol: a 856 szeles doboz
 * x=514-nel all (jobb szele 1370), a 452 szeles x=1414-nel -- a koz tehat 44.
 * Visszamertem a fajljabol.
 *
 * A KORABBI ERTEK 24 PIXEL VOLT, es az a MOBIL MAKETTEK koze: harom 390 pixel
 * szeles telefon all egymas mellett, 414-es lepeskozzel. Vagyis gyakorisag
 * alapjan valasztott ertek kerult a szerep helyere.
 *
 * MIERT A FORRAST OLVASSA: a kosar sablonja szerver-komponens, jsdom-ban nem
 * renderelheto (merve). Amit ez mer: milyen racsot AD AT a sablon.
 */
describe("a kosár rácsa", () => {
  const forras = readFileSync(join(KOSAR, "templates/index.tsx"), "utf-8")

  /** ISMERT POZITIV KONTROLL: tenyleg a kosar sablonjat olvastuk be. */
  it("a sablon forrása olvasható, és ez tényleg a kosár", () => {
    expect(forras).toContain("CartTemplate")
    expect(forras).toContain("grid-cols-1")
  })

  /**
   * A JOBB OSZLOP FIX SAV, NEM ARANY.
   *
   * Korabban `856fr_452fr` allt itt, es ez az allitas azt rogzitette. A terv
   * nyers forrasa mind a ket lapon a FIX alakot adja (`minmax(0,1fr) 452px`);
   * a 856 a BAL oszlop kovetkezmenye 1440 pixelen (1440 - 44 - 452), amit
   * aranykent olvastunk vissza. Egy szelessegen a ketto majdnem egyforma
   * (440,953 kontra 452), ezert allt evekig eszrevetlen.
   *
   * A TAGADAST A RACS SORARA MERJUK, NEM A FAJLRA: a sablon kommentje IDEZI a
   * regi alakot, hogy elmondja, mi volt ott. Egy fajl-szintu `not.toContain`
   * ettol pirosodna, holott a kod helyes -- a javito szoveg idezi a regit.
   */
  it("a jobb oszlop fix 452 pixeles sáv, nem arány", () => {
    const racsSor = forras
      .split("\n")
      .find((sor) => sor.includes("grid-cols-1"))

    expect(racsSor).toBeDefined()
    expect(racsSor).toContain("grid-cols-[minmax(0,1fr)_452px]")
    expect(racsSor).not.toContain("856fr")
  })

  /**
   * A RACS SORAT KULON VESSZUK KI, mert a tagado allitas kulonben egy olyan
   * sztringre allna, ami sosem fordulna elo -- az halott allitas lenne.
   */
  it("a köz a mért 44 pixel, nem a mobil makettek 24-e", () => {
    const racsSor = forras
      .split("\n")
      .find((sor) => sor.includes("grid-cols-1"))

    expect(racsSor).toBeDefined()
    expect(racsSor).toContain("gap-x-[44px]")
    expect(racsSor).not.toContain("gap-x-6")
  })
})

/**
 * A KOSAR A KEZDOLAP STILUSAT KAPJA (Balazs 2026-11-02 "mindegyik mehet"; mint a kategorialap, #748): a sav oldalszele a
 * 64 pixeles kezdolapi szel (a fejlec es a lablec is ennyi). A CIMEK BETUJE 2026-12-14 OTA PICASSO TIPOGRAFIAI SZEREPE (Balazs 07:49 UTC: a talpas cimbetu kimegy, egy
 * szerephez egy betu): a fo cim es az ures kosar cime a `text-h1`, az osszegzes cime a `text-h2` szerep, talpas (`font-kiemelt`) es vilagos (`font-light`) nelkul.
 * MI PIROSIT: ha a kosar sav oldalszele a regi 56 marad; ha a fo cim, az ures kosar cime vagy az osszegzes cime sajat pixelmeretet irna a szerep helyett, vagy
 * visszaterne a talpashoz. A mobil oldalszel (16) valtozatlan.
 *
 * MIERT A FORRASBOL: a sablon szerver-komponens, jsdom-ban nem renderelheto (mert); az ures kosar cimet egy renderelt teszt is
 * nezi (`empty-cart-message.component.spec.tsx`).
 */
describe("a kosár a kezdőlap stílusában", () => {
  const olvas = (ut: string) => readFileSync(join(KOSAR, ut), "utf-8")
  const sorEleje = (forras: string, jel: string) => {
    const i = forras.indexOf(jel)
    expect(i, `${jel} hiányzik`).toBeGreaterThan(-1)
    return forras.slice(Math.max(0, i - 220), i + 220)
  }

  it("a sav oldalszele a 64 pixeles kezdőlapi szél, a mobil 16 marad", () => {
    const sav = sorEleje(
      olvas("templates/index.tsx"),
      'data-testid="cart-container"',
    )
    expect(sav).toContain("small:px-16")
    expect(sav).toContain("px-4")
    expect(sav).not.toContain("small:px-[56px]")
  })

  it.each([
    ["a fő cím", "templates/items.tsx", "cartPage.title", "text-h1"],
    [
      "az üres kosár címe",
      "components/empty-cart-message/index.tsx",
      "cartPage.emptyHeading",
      "text-h1",
    ],
    [
      "az összegzés címe",
      "templates/summary.tsx",
      "cartPage.summaryHeading",
      "text-h2",
    ],
  ])(
    "%s a tipográfiai szerepét viseli, talpas betű nélkül",
    (_nev, ut, kulcs, szerep) => {
      const cim = sorEleje(olvas(ut), kulcs)
      expect(cim).toContain(szerep)
      expect(cim).not.toContain("font-kiemelt")
      expect(cim).not.toContain("font-light")
      expect(cim).not.toMatch(/text-\[\d+px\]/)
    },
  )
})
