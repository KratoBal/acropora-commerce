import { readFileSync } from "fs"
import { join } from "path"

import { describe, expect, it } from "vitest"

/**
 * THE REVIEW STEP IS GUARDED TOO (barracuda, #1243): opened by its address with a live cart, it showed the order button without the
 * shipping confirmation. The page cannot be rendered under jsdom (`server-only`), so its source is read, as in `ures-kosar.spec.ts`;
 * the guard itself has its own behaviour test. FAILS IF the guard leaves the branch that draws the review step.
 */
const kod = readFileSync(join(__dirname, "page.tsx"), "utf8")
  .replace(/\{?\/\*[\s\S]*?\*\/\}?/g, "")
  .replace(/^\s*\/\/.*$/gm, "")

describe("the review step's shipping guard", () => {
  it("is drawn on the review step, with the cart's method and contents", () => {
    // the part after the payment page's own return: that is the branch of the delivery and the review step
    const masikAg = kod.slice(kod.indexOf("const t = await vevoiForditas"))
    expect(masikAg).toMatch(
      /step === "review" \? \(\s*<SzallitasMegerositesVedo\s+kosarId=\{cart\.id\}\s+kosarMod=\{cart\.shipping_methods\?\.at\(-1\)\?\.shipping_option_id \?\? null\}\s+kosarTetelek=\{kosarTetelUjjlenyomat\(cart\.items\)\}/,
    )
  })
})
