import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

/**
 * AZ A V2 ARCULAT BEKOTESE A SABLONBAN (termekoldal 2. kor). A sablon egy nagy szerver-komponens, amit a spec-ek nem renderelnek: a bekotes FORRAS-szinten rogzitett. MI PIROSIT: ha a ket kapcsolodo sor
 * (kiegeszitok, hasonlok) nem kapna `a2` valtozatot az `arculat` mellett; ha a "Nemreg nezted" sor az `arculat` nelkul is megjelenne (a regi oldal valtozna); ha az utvonal nem kerne az `a2` arculatot.
 */
const sablon = readFileSync(join(__dirname, "index.tsx"), "utf-8")
const torzs = readFileSync(join(__dirname, "termek-lap-torzs.tsx"), "utf-8")
const utvonal = readFileSync(
  join(
    __dirname,
    "../../../app/[countryCode]/(uj-kezdolap)/uj-termek/[handle]/page.tsx",
  ),
  "utf-8",
)

describe("az a2 arculat bekotese", () => {
  it("both related rows take the a2 variant when the look is a2, the 1b variant stays", () => {
    expect(
      sablon.match(
        /valtozat=\{vilagosLap \? "1b" : undefined\}\s*fejlecNelkul\s*arculat=\{arculat\}/g,
      ),
    ).toHaveLength(2)
  })

  it("the recently-viewed row appears only for the a2 look", () => {
    const m = sablon.match(
      /\{arculat === "a2" \? \(\s*<NemregNezted[\s\S]*?\) : null\}/,
    )
    expect(m).not.toBeNull()
    expect(sablon.match(/<NemregNezted/g)).toHaveLength(1)
  })

  it("the route asks for the a2 look, the body passes it on, and the default is no look", () => {
    expect(utvonal).toMatch(/arculat: "a2"/)
    expect(torzs).toMatch(/arculat=\{opciok\.arculat\}/)
    expect(sablon).toMatch(/arculat\?: "a2"/)
  })

  it("both MuszakiLap calls of the template get the look, the Suspense fallback included", () => {
    expect(
      sablon.match(/<MuszakiLap\s+(?:tartalek\s+)?arculat=\{arculat\}/g),
    ).toHaveLength(2)
  })

  it("the shipping lines are handed to the a2 layout only", () => {
    expect(sablon).toMatch(/szallitasResz=\{\s*arculat === "a2" \? \(/)
    expect(sablon.match(/<A2Szallitas/g)).toHaveLength(1)
  })

  it("a live animal gets the pickup-only box in place of the shipping block, and a unique live piece the WYSIWYG ribbon ONLY WHILE IT CAN BE BOUGHT (a sold one is not yours; barracuda 71848), both only for the a2 look", () => {
    const oldal = readFileSync(join(__dirname, "index.tsx"), "utf-8")
    expect(oldal).toMatch(
      /vilagaTermeknek\(product, categories\) === "sotet" \? \(\s*<EloAllatAtvetel/,
    )
    expect(oldal).toMatch(
      /arculat === "a2" &&\s*vilagaTermeknek\(product, categories\) === "sotet" &&\s*uniquePieceOf\(product\.metadata\) &&\s*anyVariantPurchasable\(product\)/,
    )
  })
})
