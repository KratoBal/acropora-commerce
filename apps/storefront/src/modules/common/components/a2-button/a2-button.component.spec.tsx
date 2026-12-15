import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { A2Provider } from "@modules/common/a2-context"

import { A2Button } from "./index"

afterEach(cleanup)

const a2 = (ertek: boolean, elem: React.ReactElement) =>
  render(<A2Provider ertek={ertek}>{elem}</A2Provider>)

/**
 * A KOZOS GOMB AZ A v2 KAPCSOLO MOGOTT (Picasso 72867: a fo gomb az oldal egyetlen narancsa; a kikapcsolt SZURKE, nem narancs; a masodlagos korvonalas). MI PIROSIT: ha a kapcsolo nelkul a regi `Button`
 * valtozna; ha az A v2 fo gombja nem a kozos narancs lenne; ha a kikapcsolt allapot narancs maradna (a kesz / nem kesz kulonbseg eltunne); ha a toltes alatt a felirat helyett a regi angol "Loading..." allna;
 * ha a masodlagos nem a korvonalas gomb; ha a kikapcsolt gomb kattinthato maradna.
 */
describe("A2Button", () => {
  it("without the switch: exactly the old Button (black, 'Loading...' while loading)", () => {
    a2(
      false,
      <>
        <A2Button data-testid="a">Tovább</A2Button>
        <A2Button data-testid="b" isLoading>
          Tovább
        </A2Button>
      </>,
    )
    expect(screen.getByTestId("a").className).toContain("bg-black")
    expect(screen.getByTestId("b").textContent).toBe("Loading...")
  })

  it("with the switch: the shared orange primary, the grey disabled state, the label kept while loading", () => {
    a2(
      true,
      <>
        <A2Button data-testid="a">Tovább</A2Button>
        <A2Button data-testid="b" disabled>
          Tovább
        </A2Button>
        <A2Button data-testid="c" isLoading>
          Tovább
        </A2Button>
      </>,
    )
    const a = screen.getByTestId("a")
    expect(a.className).toContain("bg-tk-accent")
    expect(a.className).toContain("text-button")
    const b = screen.getByTestId("b") as HTMLButtonElement
    expect(b.disabled).toBe(true)
    for (const osztaly of [
      "disabled:bg-tk-line",
      "disabled:text-tk-muted",
      "disabled:cursor-not-allowed",
    ])
      expect(b.className.split(" ")).toContain(osztaly)
    const c = screen.getByTestId("c") as HTMLButtonElement
    expect(c.disabled).toBe(true)
    expect(c.getAttribute("aria-busy")).toBe("true")
    expect(c.textContent).toBe("Tovább")
    expect(screen.getByTestId("a2-gomb-forgo")).toBeTruthy()
  })

  it("with the switch: the secondary variant is the outline button; the caller's class is kept", () => {
    a2(
      true,
      <A2Button data-testid="a" variant="secondary" className="w-full">
        Vissza
      </A2Button>,
    )
    const a = screen.getByTestId("a")
    expect(a.className).toContain("border-tk-ink")
    expect(a.className).toContain("w-full")
    expect(a.className).not.toContain("bg-tk-accent")
  })

  /*
    A NEGYSZINTES KESZLET (Picasso Gomb-szintek): kompakt elsodleges (#c94f14, 44 px, 15/700), veszelyes (korvonalas piros), es a regi oldal ezeket nem ismeri. MI PIROSIT: ha a kompakt a 52 px-es / #e8672a elsodleges lenne; ha a
    veszelyes narancs, kitoltott vagy nem piros keretes; ha kapcsolo nelkul a ket uj szint nem a regi gomb; ha a kikapcsolt kompakt nem szurke.
  */
  it("with the switch: the compact level (#c94f14, 44 px) and the danger level (outlined red), never the 52 px orange", () => {
    a2(
      true,
      <>
        <A2Button data-testid="k" variant="compact">
          Tovább
        </A2Button>
        <A2Button data-testid="v" variant="danger">
          Beküldés
        </A2Button>
        <A2Button data-testid="kd" variant="compact" disabled>
          Tovább
        </A2Button>
      </>,
    )
    const k = screen.getByTestId("k").className.split(" ")
    expect(k).toContain("bg-tk-accent-press")
    expect(k).toContain("h-[var(--touch)]")
    expect(k).not.toContain("bg-tk-accent")
    expect(k).not.toContain("h-[52px]")
    const v = screen.getByTestId("v").className.split(" ")
    expect(v).toContain("border-tk-danger")
    expect(v).toContain("text-tk-danger")
    expect(v).toContain("bg-transparent")
    expect(v).toContain("hover:bg-tk-danger")
    expect(v.join(" ")).not.toMatch(/accent|orange/)
    expect(screen.getByTestId("kd").className.split(" ")).toContain(
      "disabled:bg-tk-line",
    )
  })

  it("without the switch: compact and danger are the old primary Button", () => {
    a2(
      false,
      <>
        <A2Button data-testid="k" variant="compact">
          Tovább
        </A2Button>
        <A2Button data-testid="v" variant="danger">
          Beküldés
        </A2Button>
      </>,
    )
    for (const id of ["k", "v"])
      expect(screen.getByTestId(id).className).toContain("bg-black")
  })
})
