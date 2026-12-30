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
    // EGY LINK-STILUS AZ A V2-BEN (kartya 41321035, 18. sor): korabban a cime tintaszinu volt, a masik ketto kek
    for (const nyito of [cim, szallitas, fizetes])
      expect(nyito).toContain("${LINK} inline-flex")
  })

  it("a ceges vasarlas es a „szamlazasi cim megegyezik” pipajanak sora legalabb --touch magas", () => {
    const kod = forras("shipping-address/index.tsx")
    // a sor ket arculatban van (a2 es a regi): mindketto viseli
    const db = (cimke: string) => cimke.split("min-h-[var(--touch)]").length - 1
    expect(db(nyitocimkeLabel(kod, "ceges-vasarlas-pipa"))).toBe(2)
    expect(db(nyitocimkeLabel(kod, "billing-address-checkbox"))).toBe(2)
  })

  /*
    A PIPA NEGYZET MARAD (K19 mobil, 2026-12-21, iPhone- es Android-profil, 390 px): a „szamlazasi cim megegyezik” pipaja 22x24 px-re osszenyomodott,
    mert a hosszu felirat a flex-sorban elvette a helyet a `shrink-0` nelkuli bemenettol (a ceges pipa 24x24 maradt). A sor es a cimke 44-48 px magas
    es a cimke szovegere kattintva is atvalt (merve), tehat az erintocel rendben volt; a negyzet alakja nem. MI PIROSIT: ha a pipa barmelyik
    arculatban elveszti a `shrink-0`-t.
  */
  it("a ket pipa nem nyomodhat ossze: mindket arculatban shrink-0", () => {
    const kod = forras("shipping-address/index.tsx")
    for (const testid of ["ceges-vasarlas-pipa", "billing-address-checkbox"]) {
      const i = kod.indexOf(`data-testid="${testid}"`)
      const eleje = kod.lastIndexOf("<input", i)
      const input = kod.slice(eleje, i)
      expect(input.split("shrink-0").length - 1, testid).toBe(2)
    }
  })
})
