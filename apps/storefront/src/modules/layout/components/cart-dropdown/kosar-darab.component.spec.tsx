import { cleanup, render, screen } from "@testing-library/react"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"

import { KosarDarab } from "./kosar-darab"

afterEach(cleanup)

const bump = () =>
  screen.getByTestId("nav-cart-darab").className.includes("kosar-bump")

/**
 * A KOSAR-SZAMLALO POTTYENESE (Picasso Mozgas): csak akkor, ha a darabszam a betoltes UTAN valtozik. MI PIROSIT: ha az elso megjeles vagy a betoltes (0 -> N) is pottyen; ha a valtozatlan ujrarajzolas is; ha a valtozas nem
 * pottyen; ha a stilus nem rugos / nem 360 ms / csokkentett mozgasnal nem kapcsol ki.
 */
describe("a kosar-szamlalo pottyenese", () => {
  it("no bump on first appearance", () => {
    render(<KosarDarab darab={2} betoltve />)
    expect(bump()).toBe(false)
  })

  it("no bump while the cart has not arrived (0 -> N is not a change)", () => {
    const { rerender } = render(<KosarDarab darab={0} betoltve={false} />)
    rerender(<KosarDarab darab={3} betoltve />)
    expect(bump()).toBe(false)
  })

  it("no bump when a loaded cart goes back to not-loaded (a reload is not an edit)", () => {
    const { rerender } = render(<KosarDarab darab={3} betoltve />)
    rerender(<KosarDarab darab={0} betoltve={false} />)
    expect(bump()).toBe(false)
  })

  it("an unchanged rerender does not bump, a change after loading does", () => {
    const { rerender } = render(<KosarDarab darab={1} betoltve />)
    rerender(<KosarDarab darab={1} betoltve />)
    expect(bump()).toBe(false)
    rerender(<KosarDarab darab={2} betoltve />)
    expect(bump()).toBe(true)
    expect(screen.getByTestId("nav-cart-darab").textContent).toBe("2")
  })

  it("the style: only transform, 360 ms, the spring curve, switched off under reduced motion", () => {
    const css = readFileSync(
      join(
        __dirname,
        "..",
        "..",
        "..",
        "..",
        "styles",
        "megjelenes-tokenek.css",
      ),
      "utf-8",
    )
    expect(css).toMatch(
      /\.kosar-bump\s*\{\s*animation:\s*kosar-bump 360ms var\(--ease-spring\)/,
    )
    const kulcs =
      css.match(/@keyframes kosar-bump\s*\{([\s\S]*?)\n\}/)?.[1] ?? ""
    expect(kulcs).toContain("scale(1.28)")
    expect(kulcs.replace(/transform:\s*scale\([\d.]+\)/g, "")).not.toMatch(
      /[a-z-]+:\s/,
    )
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.kosar-bump\s*\{\s*animation:\s*none/,
    )
  })
})
