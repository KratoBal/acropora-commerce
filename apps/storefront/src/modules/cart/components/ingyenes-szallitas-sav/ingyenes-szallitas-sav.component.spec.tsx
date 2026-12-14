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
    ).toContain("ingyenes50000Ft-tól")
    const folyamat = screen.getByRole("progressbar")
    expect(folyamat.getAttribute("aria-valuenow")).toBe("41")
    expect((folyamat.firstElementChild as HTMLElement).style.width).toBe("41%")
    expect(
      screen.getByTestId("ingyenes-szallitas-sav").getAttribute("data-eleri"),
    ).toBe("nem")
  })

  it("between the limits: the reached carrier is free, the bar runs to the next one", () => {
    sav(36000)
    expect(tiszta(screen.getByTestId("ingyenes-szallitas-szoveg"))).toBe(
      "✓Ingyenesaszállítás:Foxpostcsomagpont",
    )
    expect(tiszta(screen.getByTestId("ingyenes-szallitas-kovetkezo"))).toBe(
      "Még14000Ftazingyenesszállításig(GLSházhozszállításéscsomagpont)",
    )
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
      "72",
    )
    const doboz = screen.getByTestId("ingyenes-szallitas-sav")
    expect(doboz.getAttribute("data-eleri")).toBe("igen")
    expect(doboz.getAttribute("data-mind")).toBe("nem")
  })

  it("over every limit (the 126 000 Ft cart): every carrier is named free, the bar is full, no limit is shown as a condition", () => {
    sav(126000)
    expect(tiszta(screen.getByTestId("ingyenes-szallitas-szoveg"))).toBe(
      "✓Ingyenesaszállítás:Foxpostcsomagpont,GLSházhozszállításéscsomagpont",
    )
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
      "100",
    )
    expect(
      screen.getByTestId("ingyenes-szallitas-sav").getAttribute("data-mind"),
    ).toBe("igen")
    expect(screen.queryByTestId("ingyenes-szallitas-GLS_NORMAL")).toBeNull()
    expect(screen.queryByTestId("ingyenes-szallitas-kovetkezo")).toBeNull()
    expect(
      screen.getByTestId("ingyenes-szallitas-sav").textContent,
    ).not.toContain("-tól")
  })

  it("a heavy-only cart (no limit, never free) says its shipping is charged", () => {
    sav(9000, [
      { role: "GLS_HEAVY", amount_huf: 4500, free_from_huf: null },
    ] as never)
    expect(tiszta(screen.getByTestId("ingyenes-szallitas-dijas"))).toBe(
      "Anehézárutermékekszállításadíjas.",
    )
  })

  it("nothing is drawn without a threshold line (other than heavy), without an answer or without a total", () => {
    const { container, rerender } = sav(9000, [
      { role: "MPL_HOME", amount_huf: 1500, free_from_huf: null },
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

  it("a sáv a következő határhoz tartozik: a hiányzó összeg mondata KÖZVETLENÜL a sáv felett áll, a már ingyenes futár sora fölötte; az egész bejelentett (aria-live)", () => {
    sav(36000)
    const doboz = screen.getByTestId("ingyenes-szallitas-sav")
    expect(doboz.getAttribute("aria-live")).toBe("polite")
    const sorrend = Array.from(doboz.children).map(
      (e) => e.getAttribute("data-testid") ?? e.getAttribute("role"),
    )
    expect(sorrend.indexOf("ingyenes-szallitas-szoveg")).toBeLessThan(
      sorrend.indexOf("ingyenes-szallitas-kovetkezo"),
    )
    expect(sorrend.indexOf("ingyenes-szallitas-kovetkezo")).toBeLessThan(
      sorrend.indexOf("ingyenes-szallitas-folyamat"),
    )
    expect(screen.getByRole("progressbar")).toHaveAccessibleName(
      "Haladás az ingyenes szállításig",
    )
  })
})
