import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import Boritokep from "./boritokep"

afterEach(cleanup)

const meretezve = (w: number, h: number) => {
  Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", {
    configurable: true,
    get: () => w,
  })
  Object.defineProperty(HTMLImageElement.prototype, "naturalHeight", {
    configurable: true,
    get: () => h,
  })
}

const rajzol = (w: number, h: number) => {
  meretezve(w, h)
  render(<Boritokep kep={{ src: "https://x.test/k.jpg", alt: "Korall" }} />)
  act(() => void fireEvent.load(screen.getByTestId("tartalom-boritokep")))
  return screen.getByTestId("tartalom-boritokep")
}

/**
 * A CIKK NYITOKEPE (A v2, Picasso 73346): fekvo 16:9 vagas, kozel negyzetesnel 4:3, ALLO kepet NEM vagunk (teljes kep, magassag-korlat). A meret a betolteskor derul ki. MI PIROSIT: ha az allo kep is 16:9-re vagodik (fej, allat
 * levagva); ha a fekvo kep nem 16:9; ha a negyzetes nem 4:3; ha a kiszolgalt allapot nem a fekvo; ha az alt eltunik.
 */
describe("a cikk nyitokepe", () => {
  it("landscape (1.78): 16:9, cover, centred", () => {
    const e = rajzol(1600, 900)
    expect(e.getAttribute("data-forma")).toBe("fekvo")
    expect(e.className).toContain("aspect-video")
    expect(e.className).toContain("object-cover")
  })

  it("near-square (1.19): 4:3 cover", () => {
    const e = rajzol(940, 788)
    expect(e.getAttribute("data-forma")).toBe("negyzetes")
    expect(e.className).toContain("aspect-[4/3]")
  })

  it("portrait (0.8): NOT cropped, the whole picture, its height capped", () => {
    const e = rajzol(1280, 1600)
    expect(e.getAttribute("data-forma")).toBe("allo")
    expect(e.className).toContain("object-contain")
    expect(e.className).toContain("max-h-[min(60vh,560px)]")
    expect(e.className).not.toContain("aspect-video")
    expect(e.className).not.toContain("object-cover")
  })

  it("the served state (before the size is known) is the landscape one, with the alt kept", () => {
    meretezve(0, 0)
    render(<Boritokep kep={{ src: "https://x.test/k.jpg", alt: "Korall" }} />)
    const e = screen.getByTestId("tartalom-boritokep")
    expect(e.getAttribute("data-forma")).toBe("fekvo")
    expect(e.getAttribute("alt")).toBe("Korall")
  })
})
