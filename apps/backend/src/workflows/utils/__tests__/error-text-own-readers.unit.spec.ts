import * as fs from "node:fs"
import * as path from "node:path"

/**
 * A FAILURE'S WORDS ARE READ BY `errorText` ONLY (barracuda, 2026-12-29, the eighth release's joint review). A database failure's message is
 * the whole statement with its values, an order's metadata and the buyer's note among them; `errorText` keeps the cause (#1340). A file that
 * reads `error.message ?? error` itself puts the statement in the log or in front of the colleague. #1340's own scan looks for two other forms.
 */
describe("the failure's message, read without errorText", () => {
  const own = /\?\.message\s*\?\?\s*(e|err|error|cause|reason)\b/

  it.each(["String((error as { message?: unknown } | null | undefined)?.message ?? error)", "`(${(error as Error)?.message ?? error})`"])("is seen: %s", (line) => {
    expect(line).toMatch(own)
  })

  it("is in no file of the backend", () => {
    const src = path.resolve(__dirname, "../../..")
    const files = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const at = path.join(dir, entry.name)
        if (entry.isDirectory()) return entry.name === "__tests__" || entry.name === "node_modules" ? [] : files(at)
        return entry.name.endsWith(".ts") ? [at] : []
      })
    const all = files(src)
    expect(all.length).toBeGreaterThan(300)
    expect(all.map((file) => path.relative(src, file))).toEqual(expect.arrayContaining(["workflows/utils/failed-refunds.ts", "workflows/utils/money-after-cancel.ts"]))
    expect(all.filter((file) => own.test(fs.readFileSync(file, "utf8"))).map((file) => path.relative(src, file))).toEqual([])
  })
})
