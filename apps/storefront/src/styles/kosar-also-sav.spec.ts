// @vitest-environment node
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

const css = readFileSync(join(__dirname, "globals.css"), "utf-8")
const config = readFileSync(
  join(__dirname, "../../tailwind.config.js"),
  "utf-8",
)

/**
 * A KOSAR RAGASZTOTT ALSO SAVJA NEM TAKARHATJA A FOKUSZT (barracuda 72016). MI PIROSIT: ha a `scroll-padding-bottom` kikerul vagy a sav magassaga ala esik (a sav ~76 px); ha a szabaly nem
 * csak a kosar lapra vonatkozik (minden oldalon megnovelne a gorgetesi margot); ha a torespont elter a savet rogzito `small` toresponttol.
 */
describe("a kosár telefonos alsó sávja", () => {
  const blokk =
    /@media \(max-width: ([\d.]+)px\) \{\s*html:has\(\[data-testid="cart-page"\]\) \{\s*scroll-padding-bottom: (\d+)px;/.exec(
      css,
    )

  it("a gorgetesi margo legalabb a sav magassaga, csak a kosar lapon", () => {
    expect(blokk).not.toBeNull()
    expect(Number(blokk![2])).toBeGreaterThanOrEqual(76)
  })

  it("ugyanott ér véget, ahol a sáv rögzített: a small töréspont (1024 px) alatt", () => {
    const small = /(?<![a-z0-9])small:\s*"(\d+)px"/.exec(config)
    expect(small).not.toBeNull()
    expect(Math.ceil(Number(blokk![1]))).toBe(Number(small![1]))
  })
})
