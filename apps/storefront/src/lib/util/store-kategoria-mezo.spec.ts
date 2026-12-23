import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"

import { describe, expect, it } from "vitest"

const GYOKER = join(__dirname, "../..")

/** The quoted text on a line that asks for `categories.id` or `+categories`; `*categories` is the form that works. */
const SZUK = /["'`][^"'`]*(?:\bcategories\.id\b|\+categories\b)[^"'`]*["'`]/
const kodSor = (sor: string) => !/^\s*(?:\*|\/\/|\/\*)/.test(sor)
const talal = (sor: string) => kodSor(sor) && SZUK.test(sor)

/**
 * THE STORE API ANSWERS `categories.id` AND `+categories` WITH NO CATEGORIES AT ALL (measured 2026-12-23 on the test shop: 0 of 20
 * products, `*categories`: 20 of 20). Nothing fails, the list is just empty, so two places ran for months without doing anything (the
 * sitemap's filter, the livestock mark). WHAT TURNS IT RED: a file of the storefront asking for the narrow form again.
 */
describe("no storefront request asks for the narrow category field", () => {
  it("the pattern sees the two forms that were there, and not the working one", () => {
    expect(talal('        fields: "handle,updated_at,categories.id",')).toBe(
      true,
    )
    expect(talal("      fields: `${MEZOK}+categories.id`,")).toBe(true)
    expect(talal('  "id,*categories,variants.id"')).toBe(false)
    expect(talal(" * `*categories`, not `categories.id`: the answer")).toBe(
      false,
    )
  })

  it("the source has none", () => {
    const fajlok = readdirSync(GYOKER, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !/\.spec\.tsx?$/.test(f))
      .map((f) => join(GYOKER, f))
    expect(fajlok.length).toBeGreaterThan(500)
    const lelet = fajlok.flatMap((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .flatMap((sor, i) =>
          talal(sor) ? [`${relative(GYOKER, f)}:${i + 1}`] : [],
        ),
    )
    expect(lelet).toEqual([])
  })
})
