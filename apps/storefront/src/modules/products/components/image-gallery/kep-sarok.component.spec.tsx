import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))

import ImageGallery from "."
import { KepBlokk } from "./kep-blokk"

/*
  THE BADGE STANDS IN THE PICTURE'S CORNER, NOT THE BOX'S (acrobot 85267). WHAT TURNS THESE RED: the layer no longer takes the loaded
  picture's shape, or the badge leaves it.
*/

afterEach(cleanup)

const meretez = (kep: HTMLImageElement, w: number, h: number) => {
  Object.defineProperty(kep, "complete", { configurable: true, value: true })
  Object.defineProperty(kep, "naturalWidth", { configurable: true, value: w })
  Object.defineProperty(kep, "naturalHeight", { configurable: true, value: h })
}

describe("the badge's layer", () => {
  it("in the gallery takes the loaded picture's shape and holds the badge", async () => {
    render(
      <ImageGallery
        images={[{ id: "a", url: "https://kep.example/a.jpg" } as never]}
        uniquePiece
        elkelt
      />,
    )
    const sarok = screen.getByTestId("kep-sarok")
    expect(sarok).toContainElement(screen.getByTestId("unique-piece-badge"))
    expect(screen.getByTestId("unique-piece-badge")).toHaveTextContent(
      "Nem elérhető",
    )
    const kep = screen.getByTestId("nagy-kep").querySelector("img")!
    meretez(kep, 800, 600)
    fireEvent.load(kep)
    // next/image tells of the load only after the picture has decoded
    await waitFor(() =>
      expect(sarok).toHaveAttribute("data-arany", String(800 / 600)),
    )
  })

  it("on the plain photo block takes it too", () => {
    render(
      <KepBlokk
        kepek={[{ id: "a", url: "https://kep.example/a.jpg" }]}
        alt="Darab"
        jelveny={<span data-testid="jel">1 db</span>}
      />,
    )
    const sarok = screen.getByTestId("kep-sarok")
    expect(sarok).toContainElement(screen.getByTestId("jel"))
    const kep = screen.getByTestId("vaz-foto") as HTMLImageElement
    meretez(kep, 600, 900)
    fireEvent.load(kep)
    expect(sarok).toHaveAttribute("data-arany", String(600 / 900))
  })
})
