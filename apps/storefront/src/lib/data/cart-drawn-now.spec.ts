import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const SRC = join(__dirname, "../..")

/** card 36111a19. WHAT TURNS THIS RED: one of the three places that draw the cart reads the cached one again. */
describe("what draws the cart reads it as it stands now", () => {
  it.each([
    "app/[countryCode]/(main)/cart/page.tsx",
    "app/[countryCode]/(checkout)/checkout/page.tsx",
    "lib/data/kosar-allapot.ts",
  ])("%s", (file) => {
    const reads = readFileSync(join(SRC, file), "utf8").match(
      /\bretrieveCart\([^)]*\)/g,
    )
    expect(reads).toEqual(["retrieveCart(undefined, undefined, { now: true })"])
  })
})
