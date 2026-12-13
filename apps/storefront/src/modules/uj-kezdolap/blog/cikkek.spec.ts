import { describe, expect, it } from "vitest"

import type { TartalomListaElem } from "@lib/data/tartalom"

import { CIKK_DB, legfrissebbCikkek } from "./cikkek"

const cikk = (
  handle: string,
  over: Partial<TartalomListaElem> = {},
): TartalomListaElem => ({
  kind: "ARTICLE",
  handle,
  title: `Cím ${handle}`,
  summary: null,
  cover_image_url: null,
  cover_image_alt: null,
  published_at: null,
  updated_at: null,
  ...over,
})

/**
 * A NYITOOLDAL LEGFRISSEBB CIKKEI (A v2). MI PIROSIT: ha nem harom jonne; ha nem a legujabbak (a lista sorrendjere hagyatkozna); ha oldal (PAGE) is bekerulne a cikkek koze; ha cimtelen
 * sor lenne kartya; ha a datum nelkuli cikk megelozne a datumosat; ha a hibas datum elore kerulne; ha az azonos datumu cikkek sorrendje felcserelodne.
 */
describe("legfrissebbCikkek", () => {
  it("the newest three by publication date, whatever order the list came in", () => {
    const lista = [
      cikk("regi", { published_at: "2024-01-01T00:00:00Z" }),
      cikk("uj", { published_at: "2026-12-05T00:00:00Z" }),
      cikk("kozep", { published_at: "2025-06-01T00:00:00Z" }),
      cikk("legregebbi", { published_at: "2020-01-01T00:00:00Z" }),
    ]
    expect(CIKK_DB).toBe(3)
    expect(legfrissebbCikkek(lista).map((c) => c.handle)).toEqual([
      "uj",
      "kozep",
      "regi",
    ])
  })

  it("only articles with a title; pages and untitled rows are left out", () => {
    const lista = [
      cikk("oldal", { kind: "PAGE", published_at: "2026-12-05T00:00:00Z" }),
      cikk("cimtelen", { title: "  ", published_at: "2026-12-04T00:00:00Z" }),
      cikk("jo", { published_at: "2026-01-01T00:00:00Z" }),
    ]
    expect(legfrissebbCikkek(lista).map((c) => c.handle)).toEqual(["jo"])
  })

  it("an undated or badly dated article goes after the dated ones, ties keep the list's order", () => {
    const lista = [
      cikk("datum-nelkul"),
      cikk("hibas", { published_at: "nem datum" }),
      cikk("a", { published_at: "2026-01-01T00:00:00Z" }),
      cikk("b", { published_at: "2026-01-01T00:00:00Z" }),
    ]
    expect(legfrissebbCikkek(lista, 4).map((c) => c.handle)).toEqual([
      "a",
      "b",
      "datum-nelkul",
      "hibas",
    ])
  })

  it("fewer than three, or none: as many as there are", () => {
    expect(legfrissebbCikkek([])).toEqual([])
    expect(legfrissebbCikkek([cikk("egy")])).toHaveLength(1)
  })
})
