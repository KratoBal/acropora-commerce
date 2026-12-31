import * as fs from "node:fs"
import * as path from "node:path"

import { errorText } from "../error-text"

// card caf47726: a Medusa workflow rethrows a PLAIN object, and `String(error)` of it is "[object Object]" in the log
describe("a failure's own words in the log", () => {
  it("reads the message of the plain object a workflow throws", () => {
    expect(errorText({ message: "the card was refused", name: "Error" })).toBe("the card was refused")
    expect(errorText(new Error("boom"))).toBe("boom")
    expect(errorText("plain")).toBe("plain")
  })

  it("no file of the backend writes the form that loses it", () => {
    // the three-part form, and the bare one in a template (`${String(cancelError)}`)
    const losing = /(\w+) instanceof Error\s*\?\s*\1\.message\s*:\s*String\(\1\)|\$\{String\(\w*[eE]rr(or)?\)\}/
    const src = path.resolve(__dirname, "../../..")
    const files = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const at = path.join(dir, entry.name)
        if (entry.isDirectory()) return entry.name === "__tests__" || entry.name === "node_modules" ? [] : files(at)
        return entry.name.endsWith(".ts") ? [at] : []
      })
    const all = files(src)
    // the scan really saw the sources, the files the card names among them
    expect(all.length).toBeGreaterThan(300)
    const seen = all.map((file) => path.relative(src, file))
    for (const named of [
      "workflows/utils/gift-card-surplus/surplus.ts",
      "workflows/utils/split-completion.ts",
      "workflows/utils/split-completion-operations.ts",
      "workflows/utils/pickup-retry.ts",
      "subscribers/order-placed-finish-pickup.ts",
    ])
      expect(seen).toContain(named)
    expect(all.filter((file) => losing.test(fs.readFileSync(file, "utf8"))).map((file) => path.relative(src, file))).toEqual([])
  })
})
