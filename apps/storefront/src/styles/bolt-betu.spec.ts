import { join } from "node:path"
import postcss from "postcss"
import tailwindcss from "tailwindcss"
import { describe, expect, it } from "vitest"

/*
  A BOLT BETUJE (kartya 125456f5). MI PIROSIT: ha a lefordult stilus barmely szoveg-szabalya az Intert keri (a bolt nem tolti
  be), vagy a Medusa UI osztalyai kimaradnak a bolt betujebol. A forditas a valodi konfiggal megy, a fontos osztalyokkal.
*/
const fordit = async (osztalyok: string): Promise<string> => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const config = require("../../tailwind.config.js")
  const eredmeny = await postcss([
    tailwindcss({
      ...config,
      content: [{ raw: osztalyok, extension: "html" }],
    }),
  ]).process("@tailwind base; @tailwind components; @tailwind utilities;", {
    from: join(__dirname, "bolt-betu.css"),
  })
  return eredmeny.css
}

const OSZTALYOK =
  "txt-medium txt-medium-plus txt-small txt-small-plus txt-xsmall txt-large txt-xlarge-plus txt-compact-small-plus h1-core h2-core font-sans"

describe("a bolt szöveg-betűje", () => {
  it("sehol nem kér Intert, és az alap a bolt lánca", async () => {
    const css = await fordit(OSZTALYOK)
    // a preset sajat szabalya meg ott all, utana a bolte: az utolso ervenyes
    const utolso = new Map<string, string>()
    postcss.parse(css).walkRules((szabaly) => {
      szabaly.walkDecls("font-family", (d) => {
        utolso.set(szabaly.selector, d.value)
      })
    })
    const intert = Array.from(utolso).filter(([, betu]) =>
      betu.startsWith("Inter"),
    )
    expect(intert).toEqual([])
    for (const osztaly of [".txt-medium", ".txt-small", ".h1-core"])
      expect(utolso.get(osztaly)).toBe("var(--acr-font-sans)")
    // a lap alapja (preflight) is a bolt lanca
    expect(css).toMatch(/html[^{]*\{[^}]*font-family: var\(--acr-font-sans\)/)
  })
})
