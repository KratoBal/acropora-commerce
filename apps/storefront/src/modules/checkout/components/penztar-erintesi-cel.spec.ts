import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

/*
  A PENZTAR ERINTESI CELJEI 390 PX-EN (K19, mobil penztar, 2026-12-17; mert: a teszt kirakaton a Fizetes es a Szallitas lepes osszegzo „Szerkesztes” gombja
  79x22 px, a szamlazasi pipak sora 22-24 px magas volt; a minimum --touch = 44 px). MI PIROSIT: ha valamelyik ezek kozul a `--touch` minimalis
  magassaga nelkul marad. A forrasra meres (a komponenst a jsdom nem merheti meg: nincs elrendezes): a kommentek nelkul, az elem sajat nyitocimkejen.
*/
const forras = (fajl: string) =>
  readFileSync(join(__dirname, fajl), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")

/** Annak az elemnek a nyitocimkeje (a `<` ... `>`), amelyik a megadott data-testid-t viseli. */
const nyitocimke = (kod: string, testid: string) => {
  const i = kod.indexOf(`data-testid="${testid}"`)
  expect(i, testid).toBeGreaterThan(-1)
  const eleje = kod.lastIndexOf("<", i)
  const vege = kod.indexOf(">", i)
  return kod.slice(eleje, vege)
}
const nyitocimkeLabel = (kod: string, inputTestid: string) => {
  const i = kod.indexOf(`data-testid="${inputTestid}"`)
  expect(i, inputTestid).toBeGreaterThan(-1)
  const eleje = kod.lastIndexOf("<label", i)
  return kod.slice(eleje, kod.indexOf(">", eleje))
}

describe("a penztar erintesi celjei", () => {
  it("az osszegzo Szerkesztes gombok (cim, szallitas, fizetes) legalabb --touch magasak", () => {
    const cim = nyitocimke(forras("addresses/index.tsx"), "edit-address-button")
    const szallitas = nyitocimke(
      forras("shipping/index.tsx"),
      "edit-delivery-button",
    )
    const fizetes = nyitocimke(
      forras("payment/index.tsx"),
      "edit-payment-button",
    )
    expect(cim).toContain("min-h-[var(--touch)]")
    expect(szallitas).toContain("min-h-[var(--touch)]")
    expect(fizetes).toContain("min-h-[var(--touch)]")
  })

  it("a ceges vasarlas es a „szamlazasi cim megegyezik” pipajanak sora legalabb --touch magas", () => {
    const kod = forras("shipping-address/index.tsx")
    // a sor ket arculatban van (a2 es a regi): mindketto viseli
    const db = (cimke: string) => cimke.split("min-h-[var(--touch)]").length - 1
    expect(db(nyitocimkeLabel(kod, "ceges-vasarlas-pipa"))).toBe(2)
    expect(db(nyitocimkeLabel(kod, "billing-address-checkbox"))).toBe(2)
  })
})
