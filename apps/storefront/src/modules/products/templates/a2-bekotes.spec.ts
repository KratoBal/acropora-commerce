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

  it("both MuszakiLap calls get the look, and the frame hands it to the a2 layout instead of LapVaz", () => {
    expect(
      sablon.match(/<MuszakiLap\s+(?:tartalek\s+)?arculat=\{arculat\}/g),
    ).toHaveLength(2)
    const muszaki = readFileSync(
      join(__dirname, "muszaki-lap/index.tsx"),
      "utf-8",
    )
    expect(muszaki).toMatch(
      /if \(arculat === "a2"\)\s*return <A2Lap tartalom=\{tartalom\} morzsa=\{morzsaResz\} locale=\{locale\} \/>/,
    )
    expect(muszaki.indexOf('arculat === "a2"')).toBeLessThan(
      muszaki.indexOf("<LapVaz"),
    )
  })

  it("the description is compacted for the a2 look only", () => {
    const muszaki = readFileSync(
      join(__dirname, "muszaki-lap/index.tsx"),
      "utf-8",
    )
    expect(muszaki).toMatch(
      /arculat === "a2"\s*\?\s*\{\s*\.\.\.forrasTermek,\s*description: kompaktLeiras\(forrasTermek\.description\),\s*\}\s*:\s*forrasTermek/,
    )
    expect(muszaki.match(/kompaktLeiras\(/g)).toHaveLength(1)
  })
})
