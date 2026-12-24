import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

/*
  THE LIMIT BOX IS NOT SQUEEZED BY A LONG CONVERSATION (card 99a83bee). On the test shop the box under the conversation was 65
  of its 321 pixels, and „Regisztrálok" and „Belépek" were out of sight: two flex items that may both shrink lose height in
  proportion to their size, and the conversation is the big one only until it is not.

  WHAT IT DOES NOT PROVE: this reads the stylesheet, not a laid-out page (jsdom has no layout). The heights were measured in a
  browser.
*/
const CSS = readFileSync(join(__dirname, "sutyerak.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
)

const shrinkOf = (selector: string): number => {
  const rule = new RegExp(`(?:^|\\n)\\${selector} \\{([^}]*)\\}`).exec(CSS)
  const flex = /\bflex:\s*[\d.]+\s+([\d.]+)\s/.exec(rule?.[1] ?? "")
  if (!flex) throw new Error(`no three-part flex on ${selector}`)
  return Number(flex[1])
}

describe("the chat window's two parts that can shrink", () => {
  it("the conversation gives way long before the box under it", () => {
    expect(shrinkOf(".sk-torzs")).toBeGreaterThanOrEqual(
      100 * shrinkOf(".sk-lab"),
    )
    expect(shrinkOf(".sk-lab")).toBeGreaterThan(0)
  })
})
