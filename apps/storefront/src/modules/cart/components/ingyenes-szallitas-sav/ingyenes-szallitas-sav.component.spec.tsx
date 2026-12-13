import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { translator } from "@lib/i18n/dictionary"

import IngyenesSzallitasSav from "./index"

afterEach(cleanup)

const FOX = { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 } as const
const GLS = {
  role: "GLS_NORMAL",
  amount_huf: 3500,
  free_from_huf: 50000,
} as const

const sav = (
  arukOsszege: number,
  sorok: readonly (typeof FOX | typeof GLS)[] | null = [GLS, FOX],
  nyelv: "hu" | "en" = "hu",
) =>
  render(
    <IngyenesSzallitasSav
      sorok={sorok}
      arukOsszege={arukOsszege}
      penznem="huf"
      t={translator(nyelv)}
    />,
  )

const tiszta = (e: Element | null) => (e?.textContent ?? "").replace(/\s/g, "")

/**
 * AZ INGYENES SZALLITAS SAVJA A KOSARBAN. MI PIROSIT: ha a hianyzo osszeg nem a bolt sajat hatarabol szamolodna, vagy nem a legalacsonyabb hataru futarra szolna; ha a hatar elerese utan is hianyt mondana; ha a tobbi futar hatara
 * hianyozna; ha a folyamatjelzo nem a tenyleges aranyt (a szazalekot) mutatna, vagy nem kapna role-t; ha hatar nelkul (nehez, csak bolti, nincs valasz) valami kirajzolodna; ha az angol oldal magyarul irna.
 */
describe("az ingyenes szállítás sávja", () => {
  it("under the threshold: the missing amount for the cheapest carrier, the other limit, and the bar at its true share", () => {
    sav(12500)
    expect(tiszta(screen.getByTestId("ingyenes-szallitas-szoveg"))).toBe(
      "Még17500Ftazingyenesszállításig(Foxpostcsomagpont)",
    )
    expect(
      tiszta(screen.getByTestId("ingyenes-szallitas-GLS_NORMAL")),
    ).toContain("ingyenes50000Ftfelett")
    const folyamat = screen.getByRole("progressbar")
    expect(folyamat.getAttribute("aria-valuenow")).toBe("41")
    expect((folyamat.firstElementChild as HTMLElement).style.width).toBe("41%")
    expect(
      screen.getByTestId("ingyenes-szallitas-sav").getAttribute("data-eleri"),
    ).toBe("nem")
  })

  it("at the threshold: free, full bar, no missing amount", () => {
    sav(30000)
    expect(tiszta(screen.getByTestId("ingyenes-szallitas-szoveg"))).toBe(
      "Ingyenesaszállítás(Foxpostcsomagpont)",
    )
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
      "100",
    )
    expect(
      screen.getByTestId("ingyenes-szallitas-sav").getAttribute("data-eleri"),
    ).toBe("igen")
  })

  it("nothing is drawn without a threshold line, without an answer or without a total", () => {
    const { container, rerender } = sav(9000, [
      { role: "GLS_HEAVY", amount_huf: 4500, free_from_huf: null },
    ] as never)
    expect(container.firstChild).toBeNull()
    rerender(
      <IngyenesSzallitasSav
        sorok={null}
        arukOsszege={9000}
        penznem="huf"
        t={translator("hu")}
      />,
    )
    expect(container.firstChild).toBeNull()
    rerender(
      <IngyenesSzallitasSav
        sorok={[FOX]}
        arukOsszege={0}
        penznem="huf"
        t={translator("hu")}
      />,
    )
    expect(container.firstChild).toBeNull()
  })

  it("the English page speaks English", () => {
    sav(12500, [GLS, FOX], "en")
    const szoveg = screen.getByTestId("ingyenes-szallitas-szoveg").textContent
    expect(szoveg).toContain("more for free shipping")
    expect(szoveg).toContain("Foxpost parcel point")
    expect(szoveg).not.toContain("Még")
  })
})
