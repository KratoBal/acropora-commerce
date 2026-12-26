import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

let lepes: string | null = "delivery"
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(lepes ? `step=${lepes}` : ""),
}))

import { lepesCim } from "@lib/util/lepes-cim"

import LepesGorditas from "./index"

const gordit = vi.fn()
let csokkentett = false

beforeEach(() => {
  lepes = "delivery"
  csokkentett = false
  gordit.mockReset()
  Element.prototype.scrollIntoView = function (arg) {
    gordit((this as HTMLElement).dataset.lepesCim, arg)
  }
  window.matchMedia = ((q: string) => ({
    matches: q.includes("reduce") && csokkentett,
  })) as unknown as typeof window.matchMedia
  if (!globalThis.CSS?.escape)
    vi.stubGlobal("CSS", { escape: (s: string) => s })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const Lap = () => (
  <>
    <h2 {...lepesCim("address")}>Szállítási cím</h2>
    <h2 {...lepesCim("delivery")}>Szállítás</h2>
    <h1 {...lepesCim("payment")}>Fizetés</h1>
    <h2 {...lepesCim("review")}>Ellenőrzés</h2>
    <LepesGorditas />
  </>
)

/** The buyer's step: something was pressed, then the address changed. */
const lep = (ujra: ReturnType<typeof render>, cel: string | null) => {
  lepes = cel
  ujra.rerender(<Lap />)
}

/**
 * WHAT TURNS THIS RED: the buyer stays where the old button was after a step (card a712c0c7), or the page jumps when the
 * buyer did not take a step (first load, the guard after it, Back, a change that keeps the step).
 */
describe("the new checkout step is brought into view", () => {
  it.each(["payment", "review", "address"])(
    "after a press the %s step's title is scrolled to and focused",
    (cel) => {
      const lap = render(<Lap />)
      fireEvent.pointerDown(document.body)
      lep(lap, cel)
      expect(gordit.mock.calls).toEqual([
        [cel, { behavior: "smooth", block: "start" }],
      ])
      expect((document.activeElement as HTMLElement).dataset.lepesCim).toBe(cel)
    },
  )

  it("the keyboard counts as a press", () => {
    const lap = render(<Lap />)
    fireEvent.keyDown(document.body, { key: "Enter" })
    lep(lap, "payment")
    expect(gordit).toHaveBeenCalledTimes(1)
  })

  it("nothing is animated for a buyer who asks for less motion", () => {
    csokkentett = true
    const lap = render(<Lap />)
    fireEvent.pointerDown(document.body)
    lep(lap, "review")
    expect(gordit).toHaveBeenCalledWith("review", {
      behavior: "auto",
      block: "start",
    })
  })

  it("the first load moves nothing, and neither does the redirect that follows it", () => {
    lepes = "payment"
    const lap = render(<Lap />)
    lep(lap, "delivery")
    expect(gordit).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(document.body)
  })

  it("a change that keeps the step moves nothing", () => {
    const lap = render(<Lap />)
    fireEvent.pointerDown(document.body)
    lep(lap, "delivery")
    expect(gordit).not.toHaveBeenCalled()
  })

  it("the browser's Back is left to the browser, and the next press scrolls again", () => {
    const lap = render(<Lap />)
    fireEvent.pointerDown(document.body)
    lep(lap, "payment")
    gordit.mockReset()
    fireEvent.popState(window)
    lep(lap, "delivery")
    expect(gordit).not.toHaveBeenCalled()
    fireEvent.pointerDown(document.body)
    lep(lap, "payment")
    expect(gordit).toHaveBeenCalledTimes(1)
  })

  it("every title is a focus target outside the tab order", () => {
    const lap = render(<Lap />)
    for (const cim of Array.from(
      lap.container.querySelectorAll("[data-lepes-cim]"),
    ))
      expect(cim.getAttribute("tabindex")).toBe("-1")
  })
})
