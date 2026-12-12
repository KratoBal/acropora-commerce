import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { MEGNEZETT_KULCS } from "@lib/util/megnezett"

import MegnezettJegyzo from "./index"

beforeEach(() => window.localStorage.clear())
afterEach(cleanup)

/** A TERMEKLAP JEGYZI A MEGNEZETT TERMEKET (A v2). MI PIROSIT: ha nem jegyezne; ha rajzolna valamit a lapra; ha a masik termek lapjan az elozot felulirna a sorrend. */
describe("MegnezettJegyzo", () => {
  it("records the product, draws nothing, and keeps the order of visits", () => {
    const { container, rerender } = render(
      <MegnezettJegyzo handle="a" title="A" />,
    )
    expect(container.firstChild).toBeNull()
    rerender(<MegnezettJegyzo handle="b" title="B" />)
    expect(JSON.parse(window.localStorage.getItem(MEGNEZETT_KULCS)!)).toEqual([
      { handle: "b", title: "B" },
      { handle: "a", title: "A" },
    ])
  })
})
