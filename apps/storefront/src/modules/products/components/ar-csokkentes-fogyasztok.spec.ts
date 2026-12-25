import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"

/*
  A KOZLES ES A ROGZITETT MASODIK HELYEK (card 54bb3779). A termeklap ara, a termek-kartya es a vilagos lap ar-doboza renderelheto
  teszttel; a ragados mobil-sav (`mobile-actions.tsx`) es a kezdolap-kartya ar-sora (`product-preview/price.tsx`) NEM (async komponens,
  illetve a sav mockolt a lap tesztjeiben), ezert ez a ketto ELLENORZI A FORRAST: egyik sem dontheti el a kozlest az akcios arlistabol
  (`price_type`) vagy a Medusa alaparabol (`original_price`); csak a `reduction` mezo (a 30 napos legalacsonyabb ar) szolhat.
  MI PIROSIT: valaki visszatesz egy `price_type === "sale"` agat vagy egy `original_price` kiirast az egyik ketto koze.
*/
const olvas = (relativ: string) =>
  readFileSync(join(__dirname, relativ), "utf8")

describe("a ket nem renderelheto ar-hely nem dont maga a kozlesrol", () => {
  for (const [nev, fajl] of [
    ["a ragados mobil-sav", "product-actions/mobile-actions.tsx"],
    ["a kezdolap-kartya ar-sora", "product-preview/price.tsx"],
  ] as const) {
    it(`${nev}: nincs benne price_type-os dontes es nincs alapar-kiiras, van benne a reduction`, () => {
      const forras = olvas(fajl)
      expect(forras).not.toMatch(/price_type\s*===\s*["']sale["']/)
      expect(forras).not.toMatch(/\boriginal_price\b/)
      expect(forras).toMatch(/\.reduction\b/)
    })
  }
})

/*
  A KOSAR- ES RENDELES-SOROK SEM A `original_total` MEZOBOL HUZNAK AT (acrobot 57134 es 57179, barracuda 57178). A sor `original_total`-ja a
  listaar vagy a kupon elotti osszeg: nem egy korabbi eladasi ar, es a kupon nem arcsokkentes. Az athuzast a `sorCsokkentes` dont (a
  kedvezmeny elotti `unit_price`-ból, a valtozat metaadataval). MI PIROSIT: valaki a modulokban az `original_total`-t kirajzolja
  vagy abbol szamol szazalekot; a pozitiv kontroll: a negy sor-megjelenito (kosar-sor, a pénztár fizetés-lépésének Rendelésed összesítője, a közös sor-ár és az egységár) a `sorCsokkentes`-t hasznalja.
*/
const ROOT = join(process.cwd(), "src")
function fajlok(mappa: string): string[] {
  return readdirSync(mappa).flatMap((nev) => {
    const ut = join(mappa, nev)
    if (statSync(ut).isDirectory()) return fajlok(ut)
    return /\.tsx?$/.test(nev) && !/\.(spec|test)\./.test(nev) ? [ut] : []
  })
}
const kod = (forras: string) =>
  forras.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/.*$/gm, "$1 ")

describe("a kosár- és rendelés-sorok áthúzása", () => {
  const mind = fajlok(join(ROOT, "modules")).map((ut) => ({
    ut: relative(ROOT, ut),
    forras: kod(readFileSync(ut, "utf8")),
  }))

  /*
    EGY NEVESITETT KIVETEL (t-20261225-teszt-bolt-bejaras-2): a vendeg rendeles-lap a kupon ELOTTI arat irja sima sorarnak, ALATTA a
    "Kedvezmeny" sorral, hogy a sorok kiadjak a vegosszeget. Nem athuzas es nem szazalek; a masodik allitas ezt a fajlban is tiltja.
  */
  const KUPON_ELOTTI_SORAR =
    "modules/guest-order/components/guest-order-view.tsx"

  it("a modulokban senki nem olvassa az original_total mezőt, a vendég-lap kupon-előtti sorárán kívül", () => {
    expect(
      mind.filter((f) => /\.original_total\b/.test(f.forras)).map((f) => f.ut),
    ).toEqual([KUPON_ELOTTI_SORAR])
  })

  it("a vendég-lap a kupon előtti árat nem húzza át, és nem számol belőle százalékot", () => {
    const lap = mind.find((f) => f.ut === KUPON_ELOTTI_SORAR)!.forras
    expect(lap).not.toMatch(/line-through|<s>|<del\b/)
    // the field may be read only as `sorAr`'s argument (the line's price): no arithmetic, no second place
    expect(lap.replace(/\bsorAr\([^()]*\)/g, "")).not.toMatch(/original_total/)
    expect(lap).toContain("levonasSorok(")
  })

  /*
    A KOSAR ES A RENDELES UGYANAZT A SOR-MASOLATOT OLVASSA (barracuda 77278): a masolat csak akcios ar mellett keszul, a valtozat elo
    metaadata (a kulcs akcio nelkul is allhat) nem dont. MI PIROSIT: ha a modulokban valaki a `sorCsokkentes(`-t hivja kozvetlenul (az a
    valtozat metaadatabol dont), vagy a negy sor-megjelenito valamelyike elhagyja a `rendelesSorCsokkentes(`-t.
  */
  it("a modulokban senki nem hívja közvetlenül a sorCsokkentes-t (az a változat élő metaadatából döntene)", () => {
    expect(
      mind.filter((f) => /\bsorCsokkentes\(/.test(f.forras)).map((f) => f.ut),
    ).toEqual([])
  })

  it("pozitív kontroll: a kosár-sor, a Rendelésed összesítő, a közös sor-ár és az egységár a rendelesSorCsokkentes-t használja", () => {
    expect(
      mind
        .filter((f) => /\brendelesSorCsokkentes\(/.test(f.forras))
        .map((f) => f.ut)
        .sort(),
    ).toEqual([
      "modules/cart/components/item/index.tsx",
      "modules/checkout/components/rendelesed/index.tsx",
      "modules/common/components/line-item-price/index.tsx",
      "modules/common/components/line-item-unit-price/index.tsx",
    ])
  })
})
