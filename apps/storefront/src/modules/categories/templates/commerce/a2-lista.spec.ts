import { afterEach, describe, expect, it, vi } from "vitest"

import { a2Lista } from "./a2-lista"

afterEach(() => {
  vi.unstubAllEnvs()
})

/**
 * A LISTAOLDALAK EGYETLEN A V2 DONTESE (barracuda 71741, acrobot 71744). MI PIROSIT: ha a kapcsolo nelkul adna vissza az A v2 beallitast (a regi oldal valtozna); ha a pontos `true` helyett `1`, `TRUE` vagy bármi
 * más bekapcsolná; ha a kapcsolóval nem az oldal országát vinné tovább.
 */
describe("a2Lista", () => {
  it("is undefined without the switch and with any value but the exact `true`", async () => {
    expect(await a2Lista("hu")).toBeUndefined()
    for (const ertek of ["1", "TRUE", "false", "", "yes"]) {
      vi.stubEnv("ACROPORA_A2_AKTIV", ertek)
      expect(await a2Lista("hu")).toBeUndefined()
    }
  })

  it("carries the page's country and a translator with the switch on", async () => {
    vi.stubEnv("ACROPORA_A2_AKTIV", "true")
    const a2 = await a2Lista("en-hu")
    expect(a2?.countryCode).toBe("en-hu")
    expect(typeof a2?.t).toBe("function")
  })
})
