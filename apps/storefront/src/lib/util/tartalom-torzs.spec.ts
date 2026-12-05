import { readdirSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  TARTALMI_OLDAL_HANDLE,
  tartalomDatum,
  tartalomNyelvE,
  tartalomTorzs,
} from "./tartalom-torzs"

/**
 * A TUDASTAR TORZSE (d99794b8). MI PIROSIT: ha az angol szegmens is megkapja a magyar tartalmat; ha a tarolt HTML-ben allo szkript, esemeny-
 * kezelo vagy `javascript:` cim atmegy a megjelenitesre (a megjelenito sosem bizik a tarolt szovegben); ha egy csak ures cimkekbol allo torzs
 * ures dobozt rajzol; ha a datum nem budapesti napra szamol.
 */
describe("TARTALMI_OLDAL_HANDLE", () => {
  it("minden handle-nek van útvonal-mappája", () => {
    const gyoker = join(__dirname, "..", "..", "app", "[countryCode]", "(main)")
    const mappak = readdirSync(gyoker, { withFileTypes: true })
      .filter((m) => m.isDirectory())
      .map((m) => m.name)
    for (const handle of TARTALMI_OLDAL_HANDLE) expect(mappak).toContain(handle)
  })
})

describe("tartalomNyelvE", () => {
  it("csak a magyar szegmens", () => {
    expect(tartalomNyelvE("hu")).toBe(true)
    expect(tartalomNyelvE("en-hu")).toBe(false)
  })
})

describe("tartalomTorzs", () => {
  it("a szkriptet, az eseménykezelőt és a javascript: címet eldobja, a szöveget megtartja", () => {
    const tiszta =
      tartalomTorzs(
        '<p onclick="x()">Szia <a href="javascript:alert(1)">link</a></p><script>alert(1)</script>',
      ) ?? ""
    expect(tiszta).toContain("Szia")
    expect(tiszta).not.toMatch(/<script|onclick|javascript:/i)
  })

  it("üres vagy csak üres cimkékből álló törzsre null", () => {
    expect(tartalomTorzs("<p></p> <p></p>")).toBeNull()
    expect(tartalomTorzs(null)).toBeNull()
  })

  it("a kép megmarad (a cikk képei a törzsben állnak)", () => {
    expect(
      tartalomTorzs(
        '<p><img src="https://commerce-stage.acropora.hu/static/a.webp" alt="Egy korall"></p>',
      ),
    ).toContain("<img")
  })
})

describe("tartalomDatum", () => {
  it("magyar, budapesti napra számol", () => {
    // 2024-05-31 22:30 UTC már június 1 Budapesten (nyári idő, UTC+2)
    expect(tartalomDatum("2024-05-31T22:30:00.000Z")).toBe("2024. június 1.")
  })

  it("rossz vagy hiányzó értékre null, nem Invalid Date", () => {
    expect(tartalomDatum("nem datum")).toBeNull()
    expect(tartalomDatum(null)).toBeNull()
  })
})
