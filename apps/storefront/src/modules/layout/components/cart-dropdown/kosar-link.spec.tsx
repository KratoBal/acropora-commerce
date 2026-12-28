import { readFileSync } from "node:fs"
import { join } from "node:path"

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { KosarLink, kosarFelirat } from "./kosar-link"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))

afterEach(cleanup)

/**
 * A MOBIL FEJLEC CSAK A SZAMOT MUTATJA.
 *
 * A tervlap mobil kerete (390 pixel) nem a "Kosár · N" rovidebb valtozatat
 * adja, hanem CSAK A SZAMOT: a "Kosár" szo eltunik. Asztalin ott all.
 *
 * NEGY FUGGETLEN ERTEK, NEGY NEV: hogy a szam MINDIG latszik; hogy a szo a
 * kis mereten REJTVE all; hogy a felolvaso MINDKET mereten teljes mondatot
 * kap; es hogy a nav tartaleka nem egy MASODIK masolat.
 */
describe("a kosár-hivatkozás a fejlécben", () => {
  const szoSpanja = (c: HTMLElement) =>
    Array.from(c.querySelectorAll("span")).find((s) =>
      (s.textContent ?? "").includes("Kosár"),
    )

  it("a szám minden méretben látszik", () => {
    const { container } = render(<KosarLink darab={3} />)

    const szam = Array.from(container.querySelectorAll("span")).find(
      (s) => (s.textContent ?? "").trim() === "3",
    )

    expect(szam).toBeTruthy()
    expect(szam!.className).not.toContain("hidden")
  })

  it("a Kosár szó kis méreten rejtve áll, a fejléc töréspontjától (small) látszik", () => {
    const { container } = render(<KosarLink darab={3} />)

    const szo = szoSpanja(container)

    /* ISMERT POZITIV KONTROLL: a szo egyaltalan ki van rajzolva. */
    expect(szo).toBeTruthy()

    expect(szo!.className).toContain("hidden")
    expect(szo!.className).toContain("small:inline")
  })

  /**
   * A FELOLVASO MINDKET MERETEN TELJES MONDATOT KAP.
   *
   * Enelkul a mobil alak egy magaban allo szam lenne, aminek semmi nem mondja
   * meg a jelenteset. A szoveges reszek `aria-hidden`-ek, tehat a nev
   * KIZAROLAG az `aria-label`-bol jon -- kulonben a felolvaso a szot es a
   * szamot ketszer hallana.
   */
  it("a felolvasó teljes mondatot kap, a látható szövegtől függetlenül", () => {
    render(<KosarLink darab={3} />)

    const link = screen.getByTestId("nav-cart-link")

    expect(link.getAttribute("aria-label")).toBe("Kosár · 3")
    expect(link.getAttribute("aria-label")).toBe(kosarFelirat(3))

    for (const span of Array.from(link.querySelectorAll("span"))) {
      expect(span.getAttribute("aria-hidden")).toBe("true")
    }
  })

  /**
   * A FELIRAT MAGYAR, A TERV ALAKJABAN -- ATKOLTOZOTT ALLITAS.
   *
   * Eddig a `nav.spec.ts` merte, a `cart-dropdown/index.tsx` SZOVEGEN. Amikor
   * a gomb ide kerult, az az allitas pirosra ment, es helyesen: a pozitiv
   * kontrollja sult el. A fajlnev atirasa helyett renderelesre allt at, mert
   * mostantol VAN kozos renderelheto hely.
   *
   * A tagadas is atjott: eddig `Cart (0)` allt itt, angolul, a lap legjobban
   * lathato pontjan. A kozeppont a terv alakja, nem zarojel.
   */
  it("a felirat magyar, a terv alakjában", () => {
    render(<KosarLink darab={2} />)
    const link = screen.getByTestId("nav-cart-link")

    expect(link.textContent).toContain("Kosár")
    // P1b: a Figma alakja "Kosár 0" (234:38, 201:7), pont nelkul.
    expect(link.textContent?.replace(/\s+/g, " ").trim()).toBe("Kosár 2")
    expect(link.textContent).not.toContain("Cart (")
    expect(link.textContent).not.toContain("(2)")
  })

  /**
   * A FELIRAT GEOMETRIAJA A FIGMABOL (P1b, 2026-09-29). Korabban itt a regi
   * terv 46 pixeles, kitoltott gombja allt; a Figma fejlec-frame-jeiben a kosar
   * egy felirat: 13 pixel, a mod cimszineben, asztalon 600-as, mobilon 500-as
   * sulyban (234:38, 201:7; 196:10, 226:129). Doboz nincs.
   */
  it("a felirat mérete, színe és súlya a Figmából", () => {
    render(<KosarLink darab={0} />)

    const link = screen.getByTestId("nav-cart-link")

    expect(link.className).toContain("text-[13px]")
    expect(link.className).toContain("text-acr-mode-heading")
    expect(link.className).toContain("font-medium")
    expect(link.className).toContain("small:font-semibold")
    expect(link.className).not.toContain("h-[46px]")
  })

  /**
   * A NAV TARTALEKA NEM MASODIK MASOLAT.
   *
   * Korabban ket helyen allt betuere ugyanaz a gomb: itt a valodi
   * darabszammal, a `nav/index.tsx` `Suspense` tartalekaban nullaval. Ket
   * masolat ugyanarra elcsuszik, es itt a csuszas RITKAN latszana -- a
   * tartalek csak a betoltes elso pillanataiban all a lapon, tehat a mobil
   * alak hianya ott hetekig eszrevetlen maradhatna.
   *
   * A MEGJEGYZESEKET KISZEDJUK, kulonben a sajat magyarazo szovegunk lenne a
   * talalat: a fenti bekezdes maga is leirja a keresett szot.
   */
  it("mobilon az üres kosár száma halvány, a nem üresé a címszín (220:3, 226:123)", () => {
    const { rerender } = render(<KosarLink darab={0} />)
    const ures = screen.getByTestId("nav-cart-link").className.split(" ")
    expect(ures).toContain("text-acr-mode-text")
    expect(ures).toContain("small:text-acr-mode-heading")
    expect(ures).not.toContain("text-acr-mode-heading")

    rerender(<KosarLink darab={2} />)
    const teli = screen.getByTestId("nav-cart-link").className.split(" ")
    expect(teli).toContain("text-acr-mode-heading")
    expect(teli).not.toContain("text-acr-mode-text")
  })

  it("a nav Suspense-tartaléka ezt a komponenst használja, nem másolatot", () => {
    const nyers = readFileSync(
      join(__dirname, "..", "..", "templates", "nav", "index.tsx"),
      "utf-8",
    )
    const kodSzoveg = nyers
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")

    /* ISMERT POZITIV KONTROLL: tenyleg a navot olvastuk be. */
    expect(kodSzoveg).toContain("KosarLink")

    expect(kodSzoveg).not.toContain("Kosár")
  })
})

/**
 * A KOSAR OSSZEGE AZ A V2 FEJLECBEN (mockup: a kosar-gomb mellett "0 Ft"). MI PIROSIT: ha az osszeg a regi fejlecben (osszeg nelkul) megjelenne; ha az A v2-ben hianyozna vagy mobilon is latszana (a mobil csak a szamot mutatja);
 * ha a felolvaso nem hallana az osszeget (az aria-label "Kosár · N · osszeg", a lathato osszeg aria-hidden); ha osszeg nelkul valtozna az aria-label.
 */
describe("a kosár-hivatkozás összege", () => {
  it("without a total the old button, unchanged", () => {
    render(<KosarLink darab={2} />)
    expect(screen.queryByTestId("nav-cart-osszeg")).toBeNull()
  })

  it("with a total it stands beside the count, hidden on a phone, hidden from the screen reader", () => {
    render(<KosarLink darab={2} osszeg="12 500 Ft" />)
    const osszeg = screen.getByTestId("nav-cart-osszeg")
    expect(osszeg.textContent).toBe("12 500 Ft")
    expect(osszeg.className).toContain("hidden")
    expect(osszeg.className).toContain("small:inline")
    // az osszeg a szamok betujeben all (Picasso: ar, szamlalo, osszeg = Space Grotesk)
    expect(osszeg.className).toContain("font-num")
    expect(osszeg.getAttribute("aria-hidden")).toBe("true")
    // the reader hears the total too: the aria-label is the whole sentence (barracuda 71808), the visible total itself is aria-hidden
    expect(screen.getByTestId("nav-cart-link").getAttribute("aria-label")).toBe(
      `${kosarFelirat(2)} · 12 500 Ft`,
    )
    // the two numbers stay apart in the link's text, else it reads "212 500 Ft", which the name does not hold
    // (label-content-name-mismatch, nautilus 2026-12-28; barracuda 85327)
    expect(screen.getByTestId("nav-cart-link").textContent).toContain(
      `2 ${osszeg.textContent}`,
    )
  })

  /** A SZAMLALO JELVENYE (Picasso 2026-12-14; barracuda 2. pont): a darabszam kerek jelvenyben, a #c94f14 hatteren (a feher 13 px szoveg 4,55:1; a fo narancson 3,28:1 kicsi szovegre kevés). */
  it("the count sits in a round badge on the count background (not the main orange), hidden from the reader", () => {
    render(<KosarLink darab={4} osszeg="12 500 Ft" />)
    const jelveny = screen.getByTestId("nav-cart-darab")
    expect(jelveny.textContent).toBe("4")
    expect(jelveny.className).toContain("bg-tk-count")
    expect(jelveny.className).not.toContain("bg-tk-accent")
    expect(jelveny.className).toContain("rounded-full")
    expect(jelveny.getAttribute("aria-hidden")).toBe("true")
  })

  it("without a total the reader hears the count only, as before", () => {
    render(<KosarLink darab={2} />)
    expect(screen.getByTestId("nav-cart-link").getAttribute("aria-label")).toBe(
      kosarFelirat(2),
    )
  })
})
