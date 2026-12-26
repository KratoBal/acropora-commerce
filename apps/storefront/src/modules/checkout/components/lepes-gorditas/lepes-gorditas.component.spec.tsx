import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

let lepes: string | null = "delivery"
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(lepes ? `step=${lepes}` : ""),
  useParams: () => ({ countryCode: "hu" }),
}))

import { lepesCim } from "@lib/util/lepes-cim"
import PenztarUzenet from "@modules/checkout/components/penztar-uzenet"

import LepesGorditas from "./index"

const gordit = vi.fn()

beforeEach(() => {
  lepes = "delivery"
  gordit.mockReset()
  Element.prototype.scrollIntoView = function (arg) {
    gordit((this as HTMLElement).dataset.lepesCim, arg)
  }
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
        [cel, { behavior: "instant", block: "start" }],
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

  it("the checkout's message keeps the page and the focus when it arrives with the step", () => {
    // the layout's order: the page (message above the step) first, the scroller after it
    const Penztar = ({ uzenet }: { uzenet: boolean }) => (
      <>
        <main>
          {uzenet && <PenztarUzenet fajta="visszakerult" />}
          <h2 {...lepesCim(lepes as "delivery")}>Cím</h2>
        </main>
        <LepesGorditas />
      </>
    )
    lepes = "payment"
    const lap = render(<Penztar uzenet={false} />)
    fireEvent.pointerDown(document.body)
    lepes = "delivery"
    lap.rerender(<Penztar uzenet />)
    expect((document.activeElement as HTMLElement).dataset.testid).toBe(
      "penztar-uzenet",
    )
    expect(gordit.mock.calls.map(([cim]) => cim)).not.toContain("delivery")
  })
})
