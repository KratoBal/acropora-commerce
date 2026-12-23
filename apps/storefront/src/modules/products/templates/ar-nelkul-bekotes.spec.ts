import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

/**
 * AZ AR NELKULI TERMEK A RAGADOS SAVON ES A ZAROSORON SEM TEHETO KOSARBA.
 *
 * A sablon szerver-komponens, nem rajzolhato ki itt, ezert a BEKOTEST a forrason merjuk (a dontes maga az `availability.spec.ts`-ben van).
 * MI PIROSIT: ha a sav vagy a zarosor megint csak a keszlet-allapotra hallgat.
 */
const forras = readFileSync(join(__dirname, "index.tsx"), "utf8").replace(
  /\s+/g,
  " ",
)

describe("ar nelkuli termek: a ragados sav es a zarosor", () => {
  it("a kosarba vivo gomb es a sav vasarlasa az arat is nezi", () => {
    expect(forras).toContain(
      'const kosarbaTeheto = ragadosSavAllapota === "KAPHATO" && vanAr',
    )
    expect(forras).toContain('kosarbaTeheto ? ( <a href="#vaz-mennyiseg"')
    expect(forras).toContain("{a2 && kosarbaTeheto ? ( <SavVasarlas")
  })
})
