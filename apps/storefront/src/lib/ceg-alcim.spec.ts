import { describe, expect, it } from "vitest"

import { CEG, CEG_NYITVA, boltiAtvetelAlcim } from "./ceg"

/**
 * A BOLTI ATVETEL ALCIME (Picasso 73067): a bolt cime es a NYITOTT napok, a lablec forrasabol. MI PIROSIT: ha a cim vagy a nyitvatartas kulon be van gepelve (a forras valtozasa nem latszana); ha a "Zárva" nap is bekerul;
 * ha az angol oldalon magyar napnevek allnak; ha a magyar valtozat elterne a fejlec info-savjanak nyitott napjaitol.
 */
describe("boltiAtvetelAlcim", () => {
  it("hu: the company address and the open days of the footer's source, no closed day", () => {
    const szoveg = boltiAtvetelAlcim("hu")
    expect(szoveg).toBe(`${CEG.cim} · ${CEG_NYITVA.join(", ")}`)
    expect(szoveg).toContain("Pesti Gábor utca 35")
    expect(szoveg).toContain("Kedd-Péntek 10-18, Szombat 10-14")
    expect(szoveg).not.toMatch(/zárva/i)
  })

  it("en: the same, with English day names", () => {
    const szoveg = boltiAtvetelAlcim("en")
    expect(szoveg).toContain("Tue-Fri 10-18, Sat 10-14")
    expect(szoveg).not.toMatch(/Kedd|Szombat|Zárva|Closed/)
  })
})
