// @vitest-environment jsdom
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

/**
 * AN EMPTY RELATED ROW TAKES ITS HEADING WITH IT (test shop walk, 2026-12-24). The rule's selectors are read from the stylesheet and
 * matched against the frame's shape. FAILS IF the rule goes, if it hides a row that has a card, or if React's comment markers count.
 */
const css = readFileSync(join(__dirname, "globals.css"), "utf8")
const szabaly = css.match(
  /\n(:is\(\[data-a2-szakasz\][^{]+)\{\s*display: none;/,
)

/** both frames of the product page: the A v2 one (live on the test shop) and the older one */
const lap = (jelzo: string, hasonlo: string, kiegeszito: string) => {
  document.body.innerHTML = `
    <section ${jelzo}="hasonlo"><h2>Hasonló termékek</h2><div data-testid="related-products-container">${hasonlo}</div></section>
    <section ${jelzo}="kiegeszitok"><h2>Ami még kellhet hozzá</h2><div data-testid="kiegeszito-products-container">${kiegeszito}</div></section>`
  return Array.from(document.querySelectorAll(szabaly![1].trim())).map((e) =>
    e.getAttribute(jelzo),
  )
}

describe.each(["data-a2-szakasz", "data-vaz-szakasz"])(
  "the empty related sections (%s)",
  (jelzo) => {
    it("are hidden when their row resolved to nothing, comment markers included", () => {
      expect(szabaly).not.toBeNull()
      expect(lap(jelzo, "<!--$--><!--/$-->", "")).toEqual([
        "hasonlo",
        "kiegeszitok",
      ])
    })

    it("stay when the row has a card, or is still loading", () => {
      expect(
        lap(
          jelzo,
          '<ul><li><a href="/termek/x">x</a></li></ul>',
          "<div>…</div>",
        ),
      ).toEqual([])
    })
  },
)

/** The summary's "still the earlier method" line. FAILS IF it shows without a pending parcel point, or stays hidden with one. */
describe("the pending parcel point line of the summary", () => {
  const rejto = css.match(/\n(\.cart-shipping-fuggoben) \{\s*display: none;/)
  const mutato = css.match(
    /\n(body:has\([^{]+\.cart-shipping-fuggoben) \{\s*display: block;/,
  )

  it("is hidden by default and shown only while the shipping step asks for the point", () => {
    expect(rejto).not.toBeNull()
    expect(mutato).not.toBeNull()
    document.body.innerHTML = `<p class="cart-shipping-fuggoben">x</p>`
    expect(document.querySelectorAll(mutato![1])).toHaveLength(0)
    document.body.innerHTML += `<p data-testid="shipping-valassz-pont-uzenet">y</p>`
    expect(document.querySelectorAll(mutato![1])).toHaveLength(1)
  })
})
