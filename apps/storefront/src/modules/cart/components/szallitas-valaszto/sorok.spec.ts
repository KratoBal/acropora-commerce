import { describe, expect, it } from "vitest"

import { translator } from "@lib/i18n/dictionary"

import { szallitasValasztoSorok } from "./sorok"

const t = translator("hu")
const te = translator("en")

const fox = {
  id: "so_fox",
  name: "Foxpost",
  price_type: "calculated",
  service_zone: { fulfillment_set: { type: "shipping" } },
}
const glsHaz = {
  id: "so_gls",
  name: "GLS",
  price_type: "calculated",
  service_zone: { fulfillment_set: { type: "shipping" } },
}
const bolt = {
  id: "so_bolt",
  name: "Bolt",
  price_type: "flat",
  amount: 0,
  service_zone: { fulfillment_set: { type: "pickup" } },
}
const osztaly = {
  foxpostOptionId: "so_fox",
  glsPont: [],
  glsHaz: [{ option_id: "so_gls", heavy: false }],
}
const hatarok = [
  { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
  { role: "GLS_NORMAL", amount_huf: 3500, free_from_huf: 50000 },
] as never

const sorok = (over: Record<string, unknown> = {}) =>
  szallitasValasztoSorok({
    opciok: [bolt, fox, glsHaz],
    osztaly,
    ingyenes: { sorok: hatarok, arukOsszege: 20000 },
    t,
    locale: "hu",
    penznem: "huf",
    ...over,
  } as never)

const sz = (s: string) => s.replace(/ /g, " ")

/**
 * A KOSAR SZALLITASI VALASZTOJANAK SORAI (Korall kosar-szallitas-szovegek, acrobot 73256 "(A)"): a bolti atvetel ingyenes + cim + nyitvatartas; a Foxpost/GLS alsora a bolt hatarabol, "a dijat a cim megadasa utan mutatjuk"; az elert hatar
 * "Ingyenes"; ami nincs a bolt valaszaban, azt nem allitjuk. MI PIROSIT: ha a bolti sor nem ingyenes / nincs cime; ha a hatar nem a bolte; ha elo allat melle a "csak a boltban" mondat hianyzik; ha hatar nelkul hatar-mondat all; ha az elert
 * hatar nem Ingyenes; ha a szamolt ar mellett kitalalt osszeg all.
 */
describe("a szallitasi valaszto sorai", () => {
  it("pickup is free, with the address and opening hours", () => {
    const [b] = sorok()
    expect(b!.bolti).toBe(true)
    expect(b!.jobb).toEqual({ tipus: "ingyenes", szoveg: "Ingyenes" })
    // a cim es a nyitvatartas KET sor (telefonon a nyitvatartas kozepen ne torjon, Picasso 73288)
    // az alsor nem ismétli a jobb oldali "Ingyenes"-t (Korall 73301)
    expect(b!.alsor).toBe("1106 Budapest, Pesti Gábor utca 35")
    expect(b!.alsor).not.toContain("Ingyenes")
    expect(b!.alsor2).toBe("Kedd-Péntek 10-18, Szombat 10-14")
    expect(b!.alsor).not.toContain("élő állat")
  })

  it("a live-animal-only cart says the animals are handed over in the store only", () => {
    const [b] = sorok({ opciok: [bolt] })
    expect(b!.alsor).toContain("Élő állatot csak a boltban adunk át")
    expect(b!.alsor).not.toContain("Ingyenes")
    expect(b!.jobb).toEqual({ tipus: "ingyenes", szoveg: "Ingyenes" })
  })

  it("Foxpost and GLS show the shop's fee and threshold, no address needed (the fee does not depend on it)", () => {
    const [, f, g] = sorok()
    expect(sz(f!.alsor)).toBe("1 150 Ft, 30 000 Ft-tól ingyenes")
    expect(f!.jobb!.tipus).toBe("ar")
    expect(sz(f!.jobb!.szoveg)).toBe("1 150 Ft")
    expect(sz(g!.alsor)).toBe(
      "3 500 Ft, 50 000 Ft-tól ingyenes (a nehéz áru szállítása fizetős)",
    )
    expect(sz(g!.jobb!.szoveg)).toBe("3 500 Ft")
    expect(g!.jobb!.tipus).toBe("ar")
    expect(g!.alsor).not.toContain("cím")
  })

  it("a reached threshold reads Ingyenes on the right", () => {
    const [, f, g] = sorok({
      ingyenes: { sorok: hatarok, arukOsszege: 31000 },
    })
    expect(f!.jobb).toEqual({ tipus: "ingyenes", szoveg: "Ingyenes" })
    // the reached carrier shows no fee it will not charge, and no address clause (Balazs 12-14)
    expect(sz(f!.alsor)).toBe("30 000 Ft-tól ingyenes")
    expect(f!.alsor).not.toContain("cím")
    // the GLS threshold is not reached yet: still the fee
    expect(g!.jobb).toEqual({
      tipus: "ar",
      szoveg: expect.stringContaining("3"),
    })
    expect(sz(g!.alsor)).toContain("3 500 Ft, 50 000 Ft-tól ingyenes")
  })

  it("a heavy GLS option shows its own fee, with no threshold sentence (the shop gives heavy goods none)", () => {
    const [, , g] = sorok({
      osztaly: { ...osztaly, glsHaz: [{ option_id: "so_gls", heavy: true }] },
      ingyenes: {
        sorok: [
          ...(hatarok as never as unknown[]),
          { role: "GLS_HEAVY", amount_huf: 4500, free_from_huf: null },
        ],
        arukOsszege: 80000,
      },
    })
    expect(sz(g!.alsor)).toBe("4 500 Ft")
    expect(sz(g!.jobb!.szoveg)).toBe("4 500 Ft")
  })

  it("a role the shop gave no fee for keeps the address clause (nothing is made up)", () => {
    const [, f] = sorok({
      ingyenes: {
        sorok: [
          { role: "FOXPOST", amount_huf: undefined, free_from_huf: 30000 },
        ],
        arukOsszege: 20000,
      },
    })
    expect(sz(f!.alsor)).toBe(
      "30 000 Ft-tól ingyenes; a díjat a cím megadása után mutatjuk",
    )
    expect(f!.jobb).toBeNull()
  })

  it("a reached GLS threshold keeps the heavy-goods note and drops the address clause", () => {
    const [, , g] = sorok({
      ingyenes: { sorok: hatarok, arukOsszege: 52000 },
    })
    expect(sz(g!.alsor)).toBe(
      "50 000 Ft-tól ingyenes (a nehéz áru szállítása fizetős)",
    )
    expect(g!.jobb).toEqual({ tipus: "ingyenes", szoveg: "Ingyenes" })
  })

  it("the amounts in the sub-lines use non-breaking spaces (the '-tól' never wraps away from its amount)", () => {
    const [, f] = sorok()
    expect(f!.alsor).toContain("30\u00a0000\u00a0Ft-tól")
  })

  it("without a threshold from the shop no threshold sentence is made up", () => {
    const [, f] = sorok({ ingyenes: null })
    expect(f!.alsor).toBe("A díjat a cím megadása után mutatjuk")
  })

  it("a fixed fee shows the fee and the threshold", () => {
    const [f] = sorok({
      opciok: [{ ...fox, price_type: "flat", amount: 1150 }],
    })
    expect(sz(f!.alsor)).toBe("1 150 Ft, 30 000 Ft-tól ingyenes")
    expect(f!.jobb).toEqual({ tipus: "ar", szoveg: "1 150 Ft" })
  })

  it("English texts", () => {
    const [, f] = szallitasValasztoSorok({
      opciok: [bolt, fox],
      osztaly,
      ingyenes: { sorok: hatarok, arukOsszege: 0 },
      t: te,
      locale: "en",
      penznem: "huf",
    })
    expect(sz(f!.alsor)).toBe("1 150 Ft, free from 30 000 Ft")
  })
})
