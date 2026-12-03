import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

/**
 * A VEVŐNEK SZÓLÓ MONDAT A SZÓTÁRBÓL JÖN, NEM A KÓDBÓL (kártya 7bfca4eb). Ezek a fájlok 2026-12-03-ig magyar mondatot rajzoltak
 * vagy adtak vissza a vevőnek: a kedvezménykód és az ajándékkártya hibája, a céges vásárlás adószám-ellenőrzése, a linkes fizetés
 * lapja, a rendelés átadása és a kosár átvitelének sávja. Ott a mondat se az OS Vevői szövegek oldalán nem volt átírható, se az
 * angol boltban nem volt angol. Most mind szótár-kulcs.
 *
 * MI PIROSÍT: ezekben a fájlokban újra megjelenik egy ékezetes magyar szöveg (idézőjeles literal vagy JSX-szöveg), a megjegyzéseken
 * kívül. A naplóba írt (`console.error`) sorok kivételek: azokat a vevő nem látja.
 *
 * AMIT NEM LÁT: más fájlt (a lista kézi), és ékezet nélküli magyar szöveget.
 */
const SRC = join(__dirname, "../..")

const FAJLOK = [
  "lib/util/kedvezmeny-uzenet.ts",
  "lib/util/ajandekkartya.ts",
  "lib/util/penztar-adoszam.ts",
  "lib/util/rendeles-fizetese.ts",
  "lib/data/rendeles-fizetese.ts",
  "modules/checkout/components/discount-code/index.tsx",
  "modules/checkout/components/gift-card-code/index.tsx",
  "modules/rendeles-fizetese/components/link-fizetes.tsx",
  "app/[countryCode]/(main)/rendeles-fizetese/[token]/page.tsx",
  "modules/order/components/transfer-confirm/index.tsx",
  "app/[countryCode]/(main)/order/[id]/transfer/[token]/accept/page.tsx",
  "app/[countryCode]/(main)/order/[id]/transfer/[token]/decline/page.tsx",
  "modules/layout/components/cart-mismatch-banner/index.tsx",
]

const EKEZET = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/

/** A fájl vevőnek szánt magyar szövegei: idézőjeles literal és JSX-szöveg, megjegyzés és naplósor nélkül. */
function magyarSzovegek(forras: string): string[] {
  const kod = forras
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1")
    .replace(/console\.(error|warn|log)\([\s\S]*?\)\n/g, "")
  const talalat: string[] = []
  const minta = /"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`|>([^<>{}]+)</g
  let m: RegExpExecArray | null
  while ((m = minta.exec(kod)) !== null) {
    const szoveg =
      m.slice(1).find((g: string | undefined) => g !== undefined) ?? ""
    if (EKEZET.test(szoveg)) talalat.push(szoveg.trim())
  }
  return talalat
}

describe("a vevői mondat a szótárból jön (7bfca4eb)", () => {
  it.each(FAJLOK)("%s nem rajzol magyar szöveget", (fajl) => {
    expect(magyarSzovegek(readFileSync(join(SRC, fajl), "utf8"))).toEqual([])
  })

  it("a mérő látja a literalt, a JSX-szöveget, és elengedi a megjegyzést és a naplósort", () => {
    expect(
      magyarSzovegek(
        [
          'const a = "Ez a kód nem érvényes."',
          "<p>Hiba történt</p>",
          "<span>\n  <Ikon />\n  Több sorban álló szöveg\n</span>",
          "// egy megjegyzés: árvíztűrő",
          "/* blokk: tükörfúrógép */",
          'console.error("A kérés nem sikerült:", x)\n',
          'const b = t("cartPage.discountInvalid")',
        ].join("\n"),
      ),
    ).toEqual([
      "Ez a kód nem érvényes.",
      "Hiba történt",
      "Több sorban álló szöveg",
    ])
  })
})
