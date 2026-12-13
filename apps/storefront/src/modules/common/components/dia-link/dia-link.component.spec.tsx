import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu",
}))

import DiaLink from "./index"

afterEach(cleanup)

/**
 * A SLIDE LINKJE. MI PIROSIT: ha a bolti ut nem az orszagelotagos linken menne (`/hu/...`); ha egy YouTube/Facebook cim nem kulso, uj lapos, `noopener noreferrer` horgony lenne (vagy az orszagelotag
 * ele kerulne: `/hu/https:...`); ha egy MAS kulso cim kulso horgonykent jelenne meg (a bolt nem enged ki mashova); ha az osztaly, a stilus vagy a teszt-azonosito elveszne.
 */
describe("DiaLink", () => {
  it("a shop path is the shop's own link", () => {
    render(
      <DiaLink href="/termek/x" className="c" data-testid="l">
        szöveg
      </DiaLink>,
    )
    const a = screen.getByTestId("l")
    expect(a.getAttribute("href")).toBe("/hu/termek/x")
    expect(a.getAttribute("target")).toBeNull()
  })

  it("a YouTube or a Facebook address is an external anchor in a new tab, with the class, the style and the test id", () => {
    render(
      <DiaLink
        href="https://www.youtube.com/@acropora"
        className="c"
        style={{ color: "red" }}
        data-testid="l"
      >
        szöveg
      </DiaLink>,
    )
    const a = screen.getByTestId("l")
    expect(a.getAttribute("href")).toBe("https://www.youtube.com/@acropora")
    expect(a.getAttribute("target")).toBe("_blank")
    expect(a.getAttribute("rel")).toBe("noopener noreferrer")
    expect(a.className).toBe("c")
    expect(a.getAttribute("style")).toContain("red")
    expect(a.textContent).toBe("szöveg")
  })

  it("another external address is never an external anchor", () => {
    render(
      <DiaLink href="https://evil.example/x" data-testid="l">
        x
      </DiaLink>,
    )
    const a = screen.getByTestId("l")
    expect(a.getAttribute("target")).toBeNull()
    expect(a.getAttribute("href")).not.toBe("https://evil.example/x")
  })
})
