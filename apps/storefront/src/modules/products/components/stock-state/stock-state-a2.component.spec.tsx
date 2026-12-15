import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))

import { A2Provider } from "@modules/common/a2-context"

import StockState from "./index"

afterEach(cleanup)

const rajzol = (
  a2: boolean,
  availability: "KAPHATO" | "ELFOGYOTT" | "ELADVA",
) =>
  render(
    <A2Provider ertek={a2}>
      <StockState
        availability={availability}
        similarHref="/collections/elo-korallok"
        onAddToCart={vi.fn()}
      />
    </A2Provider>,
  )

/**
 * A "KOSARBA" GOMB EGY FORRASBOL (Picasso 73165, Gomb-szintek): az A v2-ben a kozos `A2Button` elsodleges szintje, NEM a `--terv-kiemel` inline szin es nem a `FO_GOMB_MERET`. MI PIROSIT: ha az A v2-ben ujra inline
 * szinnel (`--terv-kiemel`) all; ha nem a kozos elsodleges osztalyokat kapja (#e8672a: `bg-tk-accent`, 52 px: `h-[52px]`); ha a regi 54 px-es meret rajta marad; ha a kapcsolo nelkuli oldal valtozna (inline `--terv-kiemel`,
 * 54 px); ha a kikapcsolt (Nincs raktaron) nem a kozos szurke; ha az "Eladva" tovabbvivo gombja 44 px ala esik (A v2).
 */
describe("a Kosárba gomb szintje", () => {
  it("without the switch: the old button, the --terv-kiemel inline colour, 54 px", () => {
    rajzol(false, "KAPHATO")
    const gomb = screen.getByTestId("add-product-button")
    expect(gomb.getAttribute("style")).toContain("--terv-kiemel")
    expect(gomb.className).toContain("h-[54px]")
  })

  it("with the switch: the shared primary level, no inline colour, no 54 px", () => {
    rajzol(true, "KAPHATO")
    const gomb = screen.getByTestId("add-product-button")
    expect(gomb.getAttribute("style")).toBeNull()
    const osztalyok = gomb.className.split(" ")
    for (const o of ["bg-tk-accent", "h-[52px]", "text-button", "flex-1"])
      expect(osztalyok).toContain(o)
    expect(osztalyok).not.toContain("h-[54px]")
    expect(gomb.textContent).toBe("Kosárba")
  })

  it("with the switch: the sold-out button is the shared grey, the sold state's follow-up button is not under 44 px", () => {
    const { unmount } = rajzol(true, "ELFOGYOTT")
    const elfogyott = screen.getByTestId("add-product-button")
    expect((elfogyott as HTMLButtonElement).disabled).toBe(true)
    expect(elfogyott.className.split(" ")).toContain("disabled:bg-tk-line")
    unmount()
    rajzol(true, "ELADVA")
    const tovabb = screen.getByRole("button")
    expect(tovabb.className.split(" ")).not.toContain("h-10")
  })
})
