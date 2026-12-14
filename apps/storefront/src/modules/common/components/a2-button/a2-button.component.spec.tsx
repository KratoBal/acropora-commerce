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
})
