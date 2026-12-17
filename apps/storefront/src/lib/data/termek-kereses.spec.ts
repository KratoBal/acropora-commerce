import { beforeEach, describe, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({ client: { fetch: vi.fn() } }))
vi.mock("@lib/config", () => ({ sdk }))
vi.mock("server-only", () => ({}))

import { keresesTalalatok } from "./termek-kereses"

/*
  A KERESES KERESE (K19, 2026-12-16). MI PIROSIT: ha a rangsor kerese nem megy el (`rendezes=relevancia`), vagy a rangsor nelkuli hivas is kerne
  (a vevo valasztotta rendezes a mai sorrendet vegye: a vegpont `created_at` szerint ad); ha egy ures kerdes a vegpontig jut; ha a hiba nulla talalatot
  ad helyett a teljes katalogushoz vezet.
*/
beforeEach(() => {
  sdk.client.fetch.mockReset()
  sdk.client.fetch.mockResolvedValue({ ids: ["a"], count: 1, csonkolt: false })
})

describe("keresesTalalatok", () => {
  it("rangsorral kerve a vegpont rendezes=relevancia parametert kap", async () => {
    await keresesTalalatok("red sea", { relevancia: true })
    expect(sdk.client.fetch).toHaveBeenCalledWith(
      "/store/termek-kereses",
      expect.objectContaining({
        query: { q: "red sea", rendezes: "relevancia" },
      }),
    )
  })

  it("rangsor nelkul a mai keres megy: csak q", async () => {
    await keresesTalalatok("red sea")
    expect(sdk.client.fetch).toHaveBeenCalledWith(
      "/store/termek-kereses",
      expect.objectContaining({ query: { q: "red sea" } }),
    )
  })

  it("ures kerdes nem hivja a vegpontot, hiba nulla talalat", async () => {
    expect(await keresesTalalatok("   ", { relevancia: true })).toEqual({
      ids: [],
      count: 0,
      csonkolt: false,
    })
    expect(sdk.client.fetch).not.toHaveBeenCalled()
    sdk.client.fetch.mockRejectedValue(new Error("down"))
    const err = vi.spyOn(console, "error").mockImplementation(() => {})
    // a hiba ures talalat, de JELOLT: a lap nem mondhatja, hogy nincs ilyen termek (V3: a teszt-backend telepiteskor 503-at ad)
    expect(await keresesTalalatok("x", { relevancia: true })).toEqual({
      ids: [],
      count: 0,
      csonkolt: false,
      elerhetetlen: true,
    })
    err.mockRestore()
  })
})
