import { readFileSync } from "node:fs"
import { join } from "node:path"

import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import A2RagadosSav from "./ragados-sav"

type Figyelo = {
  cb: (e: { isIntersecting: boolean }[]) => void
  megfigyelt: Element[]
  lecsatlakozott: boolean
}
let figyelok: Figyelo[] = []

beforeEach(() => {
  figyelok = []
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      f: Figyelo
      constructor(cb: Figyelo["cb"]) {
        this.f = { cb, megfigyelt: [], lecsatlakozott: false }
        figyelok.push(this.f)
      }
      observe(e: Element) {
        this.f.megfigyelt.push(e)
      }
      disconnect() {
        this.f.lecsatlakozott = true
      }
    },
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document.body.innerHTML = ""
})

const oldal = () => {
  // a fo gomb az A2 info-oszlopban all, a sav tole fuggetlen elem
  const info = document.createElement("div")
  info.setAttribute("data-testid", "a2-info")
  const gomb = document.createElement("button")
  gomb.setAttribute("data-testid", "add-product-button")
  info.appendChild(gomb)
  document.body.appendChild(info)
  return gomb
}

/**
 * A TELEFONOS SAV MEGJELENESI SZABALYA (Picasso 72075). MI PIROSIT: ha a sav a fo gomb lathatosaga mellett is latszik (ket "Kosarba" par pixelre, a fo gomb teteje takarasban); ha a gomb kigorgetese utan
 * nem jelenne meg; ha elrejtve is fokuszalhato maradna (WCAG 2.4.11/aria); ha a figyelo a fo gombon kivul mast figyelne; ha a figyelo nem szunne meg; ha gomb nelkul (eladva) a vevo muvelet nelkul maradna.
 */
describe("A2RagadosSav", () => {
  it("a fo gomb lathato: a sav rejtett (nem fokuszalhato, nem felolvashato), alulra tolva", () => {
    const gomb = oldal()
    render(<A2RagadosSav>sav</A2RagadosSav>)
    expect(figyelok).toHaveLength(1)
    expect(figyelok[0].megfigyelt).toEqual([gomb])
    act(() => figyelok[0].cb([{ isIntersecting: true }]))
    const sav = screen.getByTestId("a2-ragados-sav")
    expect(sav.getAttribute("data-latszik")).toBe("nem")
    expect(sav.getAttribute("aria-hidden")).toBe("true")
    expect(sav.style.visibility).toBe("hidden")
    expect(sav.style.transform).toBe("translateY(100%)")
  })

  it("a fo gomb kigorgetodott: a sav alulrol becsuszik (240 ms token), es ujra eltunik, ha visszagorgetnek", () => {
    oldal()
    render(<A2RagadosSav>sav</A2RagadosSav>)
    act(() => figyelok[0].cb([{ isIntersecting: false }]))
    const sav = screen.getByTestId("a2-ragados-sav")
    expect(sav.getAttribute("data-latszik")).toBe("igen")
    expect(sav.style.visibility).toBe("visible")
    expect(sav.style.transform).toBe("translateY(0)")
    expect(sav.style.transition).toContain("var(--dur-base)")
    expect(sav.getAttribute("aria-hidden")).toBeNull()
    act(() => figyelok[0].cb([{ isIntersecting: true }]))
    expect(sav.getAttribute("data-latszik")).toBe("nem")
  })

  it("az iPhone aljan helyet hagy, asztalon nincs, a figyelo megszunik", () => {
    oldal()
    const { unmount } = render(<A2RagadosSav>sav</A2RagadosSav>)
    const sav = screen.getByTestId("a2-ragados-sav")
    // a jsdom az `env()` ertekes stilust eldobja, ezert a forrast olvassuk
    expect(readFileSync(join(__dirname, "ragados-sav.tsx"), "utf-8")).toContain(
      'paddingBottom: "env(safe-area-inset-bottom)"',
    )
    expect(sav.className).toContain("lg:hidden")
    unmount()
    expect(figyelok[0].lecsatlakozott).toBe(true)
  })

  it("fo gomb nelkul (eladva, nem kaphato) a sav lathato marad", () => {
    render(<A2RagadosSav>sav</A2RagadosSav>)
    expect(figyelok).toHaveLength(0)
    expect(
      screen.getByTestId("a2-ragados-sav").getAttribute("data-latszik"),
    ).toBe("igen")
  })
})
