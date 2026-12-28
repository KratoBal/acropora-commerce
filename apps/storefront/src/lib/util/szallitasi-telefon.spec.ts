import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

import {
  hasznalhatoTelefon,
  hianyzikASzallitasiTelefon,
  kosarTelefonja,
} from "./szallitasi-telefon"

const opcio = (id: string, type: string) => ({
  id,
  service_zone: { fulfillment_set: { type } },
})
const OPCIOK = [opcio("so-haz", "shipping"), opcio("so-bolt", "pickup")]
const kosar = (
  mod: string | null,
  szallitasi?: string | null,
  szamlazasi?: string | null,
) => ({
  shipping_address: { phone: szallitasi },
  billing_address: { phone: szamlazasi },
  shipping_methods: mod ? [{ shipping_option_id: mod }] : [],
})

/**
 * MI PIROSIT: ha egy "-" vagy ket szamjegy telefonszamnak szamitana; ha futaros mod szam nelkul nem jelezne; ha a bolti atvetel vagy a mod nelkuli (ajandekkartya)
 * kosar szamot kerne; ha a mercet a kirakat es a hatter maskent venne.
 */
describe("a szallitashoz hasznalhato telefonszam", () => {
  it("takes a number with the usual separators, refuses what is not one", () => {
    for (const jo of [
      "+36201234567",
      "06 20 123 4567",
      "06-1/234-5678",
      "(20) 123 4567",
    ]) {
      expect([jo, hasznalhatoTelefon(jo)]).toEqual([jo, true])
    }
    for (const rossz of [
      "",
      "-",
      "12",
      "12345678",
      "telefon",
      "+36 20 abc 4567",
      "1234567890123456",
      null,
      undefined,
    ]) {
      expect([rossz, hasznalhatoTelefon(rossz)]).toEqual([rossz, false])
    }
  })

  it("is the delivery address's number, else the billing one, as the OS sends it to the courier", () => {
    expect(kosarTelefonja(kosar("so-haz", " +361 ", "+362"))).toBe("+361")
    expect(kosarTelefonja(kosar("so-haz", "  ", "+362"))).toBe("+362")
    expect(kosarTelefonja(kosar("so-haz"))).toBe("")
  })

  it("is missing only for a courier method without a usable number", () => {
    expect(hianyzikASzallitasiTelefon(kosar("so-haz"), OPCIOK)).toBe(true)
    expect(hianyzikASzallitasiTelefon(kosar("so-haz", "-"), OPCIOK)).toBe(true)
    expect(
      hianyzikASzallitasiTelefon(kosar("so-haz", "+36201234567"), OPCIOK),
    ).toBe(false)
    expect(hianyzikASzallitasiTelefon(kosar("so-bolt"), OPCIOK)).toBe(false)
    expect(hianyzikASzallitasiTelefon(kosar(null), OPCIOK)).toBe(false)
    // the options did not arrive: nothing is claimed, the server's net stands
    expect(hianyzikASzallitasiTelefon(kosar("so-haz"), null)).toBe(false)
  })

  it("the backend holds the same pattern", () => {
    const sajat = readFileSync(
      resolve(__dirname, "szallitasi-telefon.ts"),
      "utf8",
    )
    const hatter = readFileSync(
      resolve(
        __dirname,
        "../../../../backend/src/workflows/utils/delivery-phone.ts",
      ),
      "utf8",
    )
    const minta = "/^\\+?\\d{9,15}$/.test("
    const elvalaszto = 'replace(/[\\s\\-/().]/g, "")'
    for (const szoveg of [sajat, hatter]) {
      expect(szoveg).toContain(minta)
      expect(szoveg).toContain(elvalaszto)
    }
  })
})
