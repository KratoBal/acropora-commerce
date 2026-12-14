import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { A2Provider } from "@modules/common/a2-context"

import RendelesMegjegyzes from "./index"

afterEach(cleanup)

const rajzol = (a2: boolean) =>
  render(
    <A2Provider ertek={a2}>
      <RendelesMegjegyzes
        ertek={{ vevo: "", futar: "" }}
        valtozik={() => {}}
        hazhoz
      />
    </A2Provider>,
  )

/**
 * A MEGJEGYZES MEZOK AZ A v2 KAPCSOLO MOGOTT (Picasso 72867, masodik kor). MI PIROSIT: ha a kapcsolo nelkuli mezo valtozna (szogletes, nagybetus ritkitott cimke); ha az A v2 cimkeje nagybetus/ritkitott marad;
 * ha a mezo nem a pénztar mezojenek keretet kapja (3:1 keret, lekerekitett, 3 px fokusz-gyuru); ha a szamlalo szine nem a halvany.
 */
describe("a megjegyzés mezők", () => {
  it("without the switch: the old square field and the uppercase tracked label", () => {
    rajzol(false)
    expect(screen.getByTestId("megjegyzes-vevo").className).toContain(
      "border-acr-line",
    )
    const cimke = document.querySelector("label[for=megjegyzes-vevo]")!
    expect(cimke.className).toContain("uppercase")
  })

  it("with the switch: the rounded field-border field, a sentence-case label, the muted counter", () => {
    rajzol(true)
    const mezo = screen.getByTestId("megjegyzes-vevo")
    const osztalyok = mezo.className.split(" ")
    for (const o of [
      "rounded-[var(--r-btn)]",
      "border-tk-field",
      "hover:border-tk-field-hover",
      "focus-visible:outline-[3px]",
    ])
      expect(osztalyok).toContain(o)
    expect(mezo.className).not.toContain("acr-")
    const cimke = document.querySelector("label[for=megjegyzes-vevo]")!
    expect(cimke.className).toContain("text-label")
    expect(cimke.className).not.toMatch(/uppercase|tracking-/)
    expect(screen.getAllByText(/\/1000$/)[0].className).toContain(
      "text-tk-muted",
    )
  })
})
