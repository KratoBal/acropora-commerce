import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("react-dom", async (orig) => ({
  ...(await orig<typeof import("react-dom")>()),
  useFormStatus: () => ({ pending: false }),
}))

import { A2Provider } from "@modules/common/a2-context"

import PenztarKartya from "../penztar-kartya"
import { PenztarGomb, PenztarMezo, PenztarRadioJelolo } from "./index"

afterEach(cleanup)

const a2 = (ertek: boolean, elem: React.ReactElement) =>
  render(<A2Provider ertek={ertek}>{elem}</A2Provider>)

/**
 * A PENZTAR MEZOI, KARTYAJA, GOMBJA, RADIO-JELOLOJE AZ A v2 KAPCSOLO MOGOTT (Picasso penztar.html, 72768). MI PIROSIT: ha a kapcsolo nelkuli oldal valtozna (a regi nagybetus ritkitott cimke csillaggal, a sotetkek gomb,
 * a szogletes kartya); ha az A v2-ben a cimke ujra nagybetus/ritkitott lenne vagy csillagot kapna (a felolvaso zajt kap); ha a nem kotelezo mezo nem kapna "(nem kotelezo)" jelolest, vagy a kotelezo kapna; ha a mezo nem 44 px,
 * nem a mezo-keret (3:1), nincs fokusz-gyuru; ha a lepes gombja nem a kozos narancs fo-gomb (19 px/700); ha a radio nem 24 px, mezo-keretes, kijelolve tinta kitoltesu; ha a kartya nem a kozos kartya, a cim nem a h2 szerep.
 */
describe("a pénztár az A v2 kapcsoló mögött", () => {
  it("old look without the switch: the spaced uppercase label with the asterisk, the navy button, the square card", () => {
    a2(
      false,
      <>
        <PenztarMezo label="Vezetéknév" name="n" required />
        <PenztarGomb data-testid="gomb">Tovább</PenztarGomb>
        <PenztarKartya cim="Cím" data-testid="kartya">
          x
        </PenztarKartya>
      </>,
    )
    const cimke = screen.getByText("Vezetéknév").closest("label")!
    expect(cimke.className).toContain("uppercase")
    expect(cimke.textContent).toContain("*")
    expect(screen.getByTestId("gomb").className).toContain("bg-acr-navy")
    expect(screen.getByTestId("kartya").className).toContain("border-acr-line")
  })

  it("the label is the sentence-case 13/600 role, no asterisk; only the optional field says so", () => {
    a2(
      true,
      <>
        <PenztarMezo label="Vezetéknév" name="a" required />
        <PenztarMezo label="Cégnév" name="b" />
      </>,
    )
    const kotelezo = screen.getByText("Vezetéknév").closest("label")!
    expect(kotelezo.className).toContain("text-label")
    expect(kotelezo.className).not.toMatch(/uppercase|tracking-/)
    expect(kotelezo.textContent).toBe("Vezetéknév")
    const nemKotelezo = screen
      .getByText("Cégnév", { exact: false })
      .closest("label")!
    expect(nemKotelezo.textContent).toContain("(nem kötelező)")
    expect(nemKotelezo.getAttribute("for")).toBeTruthy()
  })

  it("the field: 44 px, 8 px corner, the field border, hover, the focus ring", () => {
    a2(true, <PenztarMezo label="E-mail" name="e" data-testid="mezo" />)
    const mezo = screen.getByTestId("mezo")
    for (const osztaly of [
      "h-[var(--touch)]",
      "rounded-[var(--r-btn)]",
      "border-tk-field",
      "hover:border-tk-field-hover",
      "focus-visible:border-tk-focus",
      "focus-visible:outline-[3px]",
    ])
      expect(mezo.className.split(" ")).toContain(osztaly)
    expect(mezo.className).not.toContain("border-acr-line")
  })

  it("the step's button is the shared primary (the page's one orange); the card the shared card with the h2 role; the radio 24 px", () => {
    a2(
      true,
      <>
        <PenztarGomb data-testid="gomb">Tovább</PenztarGomb>
        <PenztarKartya cim="Szállítási cím" data-testid="kartya">
          x
        </PenztarKartya>
        <PenztarRadioJelolo kijelolt />
        <PenztarRadioJelolo kijelolt={false} />
      </>,
    )
    const gomb = screen.getByTestId("gomb")
    expect(gomb.className).toContain("bg-tk-accent")
    expect(gomb.className).toContain("text-button")
    expect(gomb.className).not.toContain("bg-acr-navy")
    // a kikapcsolt allapot SZURKE (nem a halvanyitott narancs): ugyanaz az osztaly-keszlet, mint az A2Button-e
    for (const o of ["disabled:bg-tk-line", "disabled:text-tk-muted"])
      expect(gomb.className.split(" ")).toContain(o)
    expect(gomb.className).not.toContain("disabled:opacity-60")
    expect(screen.getByTestId("kartya").className).toContain("bg-tk-surface")
    expect(
      screen.getByRole("heading", { name: "Szállítási cím" }).className,
    ).toContain("text-h2")
    const jelolok = document.querySelectorAll("[data-checked]")
    expect(jelolok).toHaveLength(2)
    expect((jelolok[0] as HTMLElement).className).toContain("h-6 w-6")
    expect((jelolok[0] as HTMLElement).className).toContain("bg-tk-ink")
    expect((jelolok[1] as HTMLElement).className).toContain("border-tk-field")
  })

  /** A SOROK MAGASSAGA EGYEZIK (Picasso 72867, 2.): a "(nem kotelezo)" jelolo nem noveli meg a cimke sormagassagat (fix `leading-5`, a jelolo `leading-none`), kulonben a Cegnev 2 px-szel lejjebb allna. MI PIROSIT: ha a cimke sormagassaga ujra nem fix; ha a jelolo sormagassaga megnovelne. */
  it("the label line height is fixed and the optional marker does not enlarge it", () => {
    a2(
      true,
      <>
        <PenztarMezo label="Cím" name="a" required />
        <PenztarMezo label="Cégnév" name="b" />
      </>,
    )
    for (const felirat of ["Cím", "Cégnév"]) {
      const cimke = screen
        .getByText(felirat, { exact: false })
        .closest("label")!
      expect(cimke.className.split(" ")).toContain("leading-5")
    }
    const jelolo = screen.getByText("(nem kötelező)")
    expect(jelolo.className.split(" ")).toContain("leading-none")
  })

  it("the country select carries the marker class of the own thin arrow (the native one is removed by the style file)", async () => {
    const { PenztarOrszag } = await import("./index")
    a2(
      true,
      <PenztarOrszag name="orszag" value="hu" onChange={() => undefined} />,
    )
    expect(document.querySelector("select")!.className).toContain(
      "penztar-select-a2",
    )
  })
})
