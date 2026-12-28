import { describe, expect, it } from "vitest"

import { en } from "./en"
import { hu } from "./hu"
import { knownText, type KnownGroup, RETIRED_HU } from "./index"

/*
  A TEXT THE OS STILL STORES IN ITS OLD WORDS STAYS ENGLISH ON THE ENGLISH PAGE (barracuda on #1319). Red when an old default is
  not recognised, when a retired text has no current key behind it, or when it is still the current text (then it is not retired).
*/
describe("the retired Hungarian defaults", () => {
  it("each one is shown in the current English, and only in English", () => {
    for (const [group, texts] of Object.entries(RETIRED_HU) as [
      KnownGroup,
      Record<string, string>,
    ][]) {
      for (const [key, old] of Object.entries(texts)) {
        const current = (hu[group] as Record<string, string>)[key]
        expect(current, `${group}.${key}`).toBeTruthy()
        expect(current, `${group}.${key}`).not.toBe(old)
        expect(knownText("en", group, old), `${group}.${key}`).toBe(
          (en[group] as Record<string, string>)[key],
        )
        expect(knownText("hu", group, old)).toBeUndefined()
      }
    }
  })

  it("the footer's old home label is Home", () => {
    expect(knownText("en", "footerText", "Nyitóoldal")).toBe("Home")
  })
})
