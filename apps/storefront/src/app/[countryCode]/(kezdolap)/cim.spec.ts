import { describe, expect, it, vi } from "vitest"

vi.mock("@lib/data/kezdolap-tartalom", () => ({ kezdolapTartalom: vi.fn() }))
vi.mock("@modules/kezdolap/marka-kinalat", () => ({ markaKinalat: vi.fn() }))
vi.mock("@modules/kezdolap/savok", () => ({ KezdolapSavok: () => null }))
vi.mock("@modules/kezdolap/tisztitas", () => ({ tisztitottTartalom: vi.fn() }))

import { generateMetadata } from "./page"

/*
  THE HOME PAGE'S TITLE IN SEARCH AND SHARES (Balazs 2026-12-28). WHAT TURNS THIS RED: the title falling back to the bare shop name, the share
  title parting from it, or the English address getting the Hungarian sentence.
*/
describe("the home page's title", () => {
  it.each([
    ["hu", "Acropora: tengeri akvarisztikai webáruház"],
    ["en-hu", "Acropora: marine aquarium web shop"],
  ])("%s", async (countryCode, cim) => {
    const meta = await generateMetadata({
      params: Promise.resolve({ countryCode }),
    })
    expect(meta.title).toBe(cim)
    expect(meta.openGraph?.title).toBe(cim)
    expect(meta.openGraph?.siteName).toBe("Acropora")
  })
})
