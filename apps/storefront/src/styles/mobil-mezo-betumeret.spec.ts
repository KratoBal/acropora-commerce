import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import postcss from "postcss"
import { describe, expect, it } from "vitest"

const src = join(__dirname, "..")
const css = postcss.parse(readFileSync(join(__dirname, "globals.css"), "utf8"))

/**
 * WHAT TURNS THIS RED: an iPhone zooms into a field again (card 48cc30fb) because the common rule is gone, misses a kind of
 * field or loses to a utility class; or somebody "fixes" the zoom by forbidding the buyer to pinch.
 */
describe("fields are at least 16 px on a phone", () => {
  it("one rule below the desktop breakpoint sets input, select and textarea to 16px, over any utility", () => {
    const rules: string[] = []
    css.walkAtRules("media", (at) => {
      if (at.params !== "(max-width: 1023.98px)") return
      at.walkRules((rule) => {
        const size = rule.nodes.find(
          (n) => n.type === "decl" && n.prop === "font-size",
        )
        if (
          size?.type === "decl" &&
          size.value === "16px" &&
          size.important &&
          /(^|,)\s*select\s*(,|$)/.test(rule.selector) &&
          /(^|,)\s*textarea\s*(,|$)/.test(rule.selector)
        )
          rules.push(rule.selector)
      })
    })
    expect(rules).toHaveLength(1)
    expect(rules[0]).toMatch(/^input:not\(/)
    expect(rules[0]).not.toMatch(
      /type="(text|email|password|search|tel|number)"/,
    )
  })

  it("no file of the app forbids pinch zoom", () => {
    const files = readdirSync(join(src, "app"), { recursive: true })
      .map(String)
      .filter((f) => /\.tsx?$/.test(f) && !f.includes(".spec."))
    expect(files.length).toBeGreaterThan(20)
    const offenders = files.filter((f) =>
      /maximumScale|maximum-scale|userScalable|user-scalable/.test(
        readFileSync(join(src, "app", f), "utf8"),
      ),
    )
    expect(offenders).toEqual([])
  })
})
