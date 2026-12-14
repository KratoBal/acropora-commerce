import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@modules/common/components/localized-client-link", () => ({
  default: ({
    children,
    href,
    ...rest
  }: {
    children: React.ReactNode
    href: string
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

import { CEG } from "./hivatkozasok"
import { LablecKeret } from "./lablec-keret"
import type { LablecAdat } from "./lablec-adat"

const LABLEC: LablecAdat = {
  bemutatkozo: null,
  oszlopok: [
    {
      azonosito: "informaciok",
      cim: "Információk",
      linkek: [{ cimke: "Szállítás", href: "/szallitas", sajat: true }],
    },
  ],
  kozossegi: [],
  alsoSor: null,
  hirlevel: null,
}

/**
 * A LABLEC ELRENDEZESE 1440 PIXELEN (commerce-lablec-igazitas, 2026-10-26).
 *
 * A jsdom nem szamol elrendezest, ezert az OSZTALYOKAT meri, amikbol a ket mert
 * hiba kovetkezett: (1) a bal oszlop (a bolt neve) a rugalmas sorban
 * osszezsugorodott, es ranyult a Kollekciok oszlopra; (2) a tartalom 24
 * pixeles margoval a lap szelehez tapadt, mikozben a fejlec es a termeklap vaza
 * 64 pixelnel kezdodik.
 *
 * MI PIROSIT: a bal oszlop ujra zsugorodhat (a `shrink-0` vagy a rogzitett
 * szelesseg eltunik); a racs elveszti a `min-w-0`-t; a tartalom elhagyja az
 * 1440 pixeles keretet vagy a 64 pixeles asztali margot; a sik hattere
 * keretbe kerul (a `<footer>` marad teljes szelessegu).
 */
describe("a lábléc elrendezése", () => {
  afterEach(cleanup)

  it("a tartalom az 1440 pixeles keretben áll, 64 pixeles asztali margóval", () => {
    render(<LablecKeret lablec={LABLEC} />)

    const osztalyok = screen
      .getByTestId("lablec-konteiner")
      .className.split(/\s+/)
    expect(osztalyok).toContain("max-w-[1440px]")
    expect(osztalyok).toContain("mx-auto")
    expect(osztalyok).toContain("px-4")
    expect(osztalyok).toContain("lg:px-16")
    // a jelolo nem a regi 24 pixeles margo
    expect(osztalyok).not.toContain("px-6")
  })

  it("a sík (a footer) nem kap szélességkorlátot", () => {
    render(<LablecKeret lablec={LABLEC} />)

    const sik = screen.getByTestId("lablec-sik").className.split(/\s+/)
    expect(sik).toContain("w-full")
    expect(sik).not.toContain("max-w-[1440px]")
  })

  it("a bemutatkozó sor csak kitöltött bemutatkozással vagy közösségi linkkel áll", () => {
    render(<LablecKeret lablec={LABLEC} />)
    expect(screen.queryByTestId("lablec-bemutatkozo-sor")).toBeNull()
    cleanup()

    render(
      <LablecKeret
        lablec={{ ...LABLEC, bemutatkozo: "<p>Tengeri akvarisztika</p>" }}
      />,
    )
    expect(screen.getByTestId("footer-bemutatkozo").textContent).toBe(
      "Tengeri akvarisztika",
    )
  })

  /**
   * A REFERENCIA SZERKEZETE (kirakat-lablec-kep, 2026-10-27): a link-oszlopok
   * es a ceges oszlop EGY racsban, nagy kepernyon negy oszlopban.
   */
  it("a link-oszlopok és a céges oszlop egy rácsban állnak", () => {
    render(<LablecKeret lablec={LABLEC} />)

    const racs = screen.getByTestId("lablec-oszlopok")
    expect(racs.className.split(/\s+/)).toContain("lg:grid-cols-4")
    expect(screen.getByTestId("footer-ceg").parentElement).toBe(racs)
    expect(
      screen.getByTestId("footer-oszlop-informaciok").parentElement
        ?.parentElement,
    ).toBe(racs)
  })

  it("a céges oszlop a fix cégadatot mutatja", () => {
    render(<LablecKeret lablec={LABLEC} />)

    const ceg = screen.getByTestId("footer-ceg").textContent ?? ""
    for (const resz of [CEG.nev, CEG.cim, CEG.telefon, CEG.email])
      expect(ceg).toContain(resz)
    expect(screen.getByTestId("footer-nyitvatartas").textContent).toBe(
      `Nyitvatartás: ${CEG.nyitvatartas.join("")}`,
    )
  })

  /**
   * A FIX ALSO SOR: Foxpost, GLS, Stripe, utana a kartyak: amig nincs meg mind az ot hivatalos jelveny (ma csak a
   * Google Pay; d707cf5f), a tartalek kep. A regi bolt harom eleme (Arukereso, Olcsobbat, SimplePay) NEM kerul ide.
   */
  it("az alsó sor a fix logók és a kártyák tartalék képe, amíg nincs meg mind az öt jelvény, a régi bolt elemei nélkül", () => {
    render(<LablecKeret lablec={LABLEC} />)

    const kepek = Array.from(
      screen.getByTestId("lablec-logosor").querySelectorAll("img"),
    )
    expect(kepek.map((k) => k.getAttribute("alt"))).toEqual([
      "FOXPOST – Packeta Group",
      "GLS",
      "Stripe",
      "Fizetési opciók: Google Pay, Apple Pay, Mastercard, Maestro, Visa",
    ])
    const sav = screen.getByTestId("lablec-also-sav").innerHTML.toLowerCase()
    for (const tilos of ["simplepay", "árukereső", "arukereso", "olcsobbat"])
      expect(sav).not.toContain(tilos)
  })
})

/**
 * A PENZTAR SZUKITETT LABLECE (Picasso 73018 / acrobot 73019). MI PIROSIT: ha a hirlevel, a bemutatkozo, a kozossegi linkek vagy a nem jogi oszlopok a szukitett lablecben maradnak; ha a jogi linkek (Informaciok), a
 * ceges elerhetoseg, a fizetesi logok vagy az also sor kiesnek; ha a szukites a kapcsolo (`a2`) nelkul is ervenyesulne (a regi penztar lablece valtozatlan); ha a teljes lablec (nem szukitett) csorbulna.
 */
describe("a pénztár szűkített lábléce", () => {
  afterEach(cleanup)
  const TELJES: LablecAdat = {
    bemutatkozo: "<p>Bemutatkozó szöveg</p>",
    oszlopok: [
      {
        azonosito: "oldalterkep",
        cim: "Oldaltérkép",
        linkek: [{ cimke: "Termékek", href: "/store", sajat: true }],
      },
      {
        azonosito: "informaciok",
        cim: "Információk",
        linkek: [
          {
            cimke: "Általános szerződési feltételek",
            href: "/aszf",
            sajat: true,
          },
        ],
      },
    ],
    kozossegi: [{ nev: "Facebook", href: "https://example.com/fb" }],
    alsoSor: null,
    hirlevel: {
      cim: "Hírlevél",
      szoveg: "Iratkozz fel",
      hozzajarulas: "Hozzájárulok",
      gomb: "Feliratkozás",
    },
  }

  it("with the switch and `szukitett`: only the legal column, the contact, the logos and the bottom line; no newsletter, intro, community links or other columns", () => {
    render(<LablecKeret lablec={TELJES} a2 szukitett />)
    expect(screen.queryByTestId("hirlevel-sor")).toBeNull()
    expect(screen.queryByText("Feliratkozás")).toBeNull()
    expect(screen.queryByTestId("lablec-bemutatkozo-sor")).toBeNull()
    expect(screen.queryByTestId("footer-kozossegi")).toBeNull()
    expect(screen.queryByTestId("footer-oszlop-oldalterkep")).toBeNull()
    expect(screen.getByTestId("footer-oszlop-informaciok")).toBeTruthy()
    expect(screen.getByText("Általános szerződési feltételek")).toBeTruthy()
    expect(screen.getByTestId("footer-ceg").textContent).toContain(CEG.email)
    expect(
      screen.getByTestId("lablec-logosor").children.length,
    ).toBeGreaterThan(2)
    expect(screen.getByTestId("footer-also-sor")).toBeTruthy()
  })

  it("without the switch the `szukitett` flag changes nothing; without the flag the full footer stays", () => {
    const { unmount } = render(<LablecKeret lablec={TELJES} szukitett />)
    expect(screen.getByText("Feliratkozás")).toBeTruthy()
    expect(screen.getByTestId("footer-oszlop-oldalterkep")).toBeTruthy()
    unmount()
    render(<LablecKeret lablec={TELJES} a2 />)
    expect(screen.getByText("Feliratkozás")).toBeTruthy()
    expect(screen.getByTestId("footer-kozossegi")).toBeTruthy()
    expect(screen.getByTestId("lablec-bemutatkozo-sor")).toBeTruthy()
  })
})
