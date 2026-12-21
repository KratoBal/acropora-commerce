// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  atiranyitasCelja,
  atiranyitasKulcs,
  atiranyitasLista,
  atiranyitasListaUrites,
} from "./atiranyitas"

/**
 * A RÉGI CÍM KULCSA ÉS A LISTA (SEO P0 PR 7c). MI PIROSIT: a kulcs eltér az OS
 * normalizálásától (percent-kód, NFD, záró `/`, nagybetű); a lista kérésenként
 * hív; egy betöltési hiba átirányítást vagy kivételt ad; a hiba után azonnal újra
 * hív.
 */
describe("atiranyitasKulcs (ugyanaz, mint az OS redirect-path.ts-e, kisbetűsen)", () => {
  it("percent-dekódolt, NFC, záró / nélkül, kisbetűs", () => {
    expect(atiranyitasKulcs("/Tropic-Pro-Reef/")).toBe("/tropic-pro-reef")
    expect(atiranyitasKulcs("/sz%C3%A1raz")).toBe("/száraz")
    expect(atiranyitasKulcs("/sza\u0301raz")).toBe("/száraz")
    expect(atiranyitasKulcs("/Pumpa-3000-liter/ora")).toBe(
      "/pumpa-3000-liter/ora",
    )
    expect(atiranyitasKulcs("/")).toBe("/")
  })

  it("hibás percent-kód nyersen, szóközös út nem kulcs", () => {
    expect(atiranyitasKulcs("/100%-os")).toBe("/100%-os")
    expect(atiranyitasKulcs("/a%20b")).toBeNull()
  })
})

describe("atiranyitasLista", () => {
  afterEach(() => {
    atiranyitasListaUrites()
    vi.unstubAllGlobals()
  })
  const lista = { redirects: [["/pumpa", "/hu/termek/p", 301]] }

  it("egyszer tölt, és 300 másodpercig a memóriából ad", async () => {
    const lekeres = vi.fn(async () => Response.json(lista))
    vi.stubGlobal("fetch", lekeres)
    const elso = await atiranyitasLista("http://m.test", "pk", 0)
    await atiranyitasLista("http://m.test", "pk", 299_000)
    expect(lekeres).toHaveBeenCalledOnce()
    expect(atiranyitasCelja(elso, "/Pumpa/")).toEqual({
      cel: "/hu/termek/p",
      statusz: 301,
    })
    await atiranyitasLista("http://m.test", "pk", 300_000)
    expect(lekeres).toHaveBeenCalledTimes(2)
  })

  it("a párhuzamos kérések egy lekérést várnak (#534 1.)", async () => {
    const lekeres = vi.fn(async () => Response.json(lista))
    vi.stubGlobal("fetch", lekeres)
    const [a, b] = await Promise.all([
      atiranyitasLista("http://m.test", "pk", 0),
      atiranyitasLista("http://m.test", "pk", 0),
    ])
    expect(lekeres).toHaveBeenCalledOnce()
    expect(a).toBe(b)
  })

  it("egy lógó backend 2 másodperc után üres listát ad, és nem áll (#534 1.)", async () => {
    const lekeres = vi.fn(
      (_: unknown, init?: RequestInit) =>
        new Promise<Response>((_, elutasit) =>
          init?.signal?.addEventListener("abort", () =>
            elutasit(new Error("abort")),
          ),
        ),
    )
    vi.stubGlobal("fetch", lekeres)
    const kezdet = Date.now()
    const ures = await atiranyitasLista("http://m.test", "pk", 0)
    expect(Date.now() - kezdet).toBeLessThan(4_000)
    expect(atiranyitasCelja(ures, "/pumpa")).toBeNull()
  })

  it("betöltési hiba: üres lista, nincs kivétel, 5 másodpercig nem próbálja újra, utána igen", async () => {
    const lekeres = vi.fn(async () => new Response("x", { status: 503 }))
    vi.stubGlobal("fetch", lekeres)
    const ures = await atiranyitasLista("http://m.test", "pk", 0)
    expect(atiranyitasCelja(ures, "/pumpa")).toBeNull()
    await atiranyitasLista("http://m.test", "pk", 4_900)
    expect(lekeres).toHaveBeenCalledOnce()
    await atiranyitasLista("http://m.test", "pk", 5_000)
    expect(lekeres).toHaveBeenCalledTimes(2)
  })
})

/**
 * A RÉGI TERMÉKCÍM A CIKKSZÁMA SZERINT (acrobot 77039). MI PIROSIT: a mért régi link (egy régebbi szöveges résszel) nem éri el a
 * terméket; egy ismeretlen cikkszám, vagy egy két különböző célra mutató cikkszám átirányít; a pontos cím nem a saját sorát kapja;
 * egy nem /spd/ cím a cikkszám-úton átirányít.
 */
describe("atiranyitasCelja, a cikkszám szerint", () => {
  const lista = new Map([
    [
      "/spd/pseudanthias_squamim/pseudanthias-squamipinnis-lyrafarku-anthias-m",
      {
        cel: "/hu/termek/pseudanthias-squamipinnis-lyrafarku-anthias-m",
        statusz: 301,
      },
    ],
    ["/spd/ketcelu/a-regi-neve", { cel: "/hu/termek/egyik", statusz: 301 }],
    ["/spd/ketcelu/a-masik-neve", { cel: "/hu/termek/masik", statusz: 301 }],
    ["/spd/ketnevu/egyik-neve", { cel: "/hu/termek/ugyanaz", statusz: 301 }],
    ["/spd/ketnevu/masik-neve", { cel: "/hu/termek/ugyanaz", statusz: 301 }],
    ["/spd/megszunt/x", { cel: "/spd/megszunt/x", statusz: 410 }],
    ["/pumpa", { cel: "/hu/termek/p", statusz: 301 }],
  ])

  it("a mért régi link (régebbi szöveges rész) a termékre visz, 301-gyel", () => {
    expect(
      atiranyitasCelja(
        lista,
        "/spd/Pseudanthias_squamiM/Pseudanthias-squamipinnis-M-Anthias",
      ),
    ).toEqual({
      cel: "/hu/termek/pseudanthias-squamipinnis-lyrafarku-anthias-m",
      statusz: 301,
    })
    // szöveges rész nélkül is, ahogy a régi bolt
    expect(atiranyitasCelja(lista, "/spd/Pseudanthias_squamiM")?.cel).toBe(
      "/hu/termek/pseudanthias-squamipinnis-lyrafarku-anthias-m",
    )
  })

  it("a pontos cím a saját sorát kapja", () => {
    expect(atiranyitasCelja(lista, "/spd/ketcelu/a-masik-neve")?.cel).toBe(
      "/hu/termek/masik",
    )
  })

  it("ismeretlen cikkszám, vagy két különböző célra mutató cikkszám: nincs átirányítás (a mai út)", () => {
    expect(atiranyitasCelja(lista, "/spd/nincsilyen/barmi")).toBeNull()
    expect(atiranyitasCelja(lista, "/spd/ketcelu/egy-harmadik-nev")).toBeNull()
  })

  it("két név ugyanarra a célra: az a cél; egy megszűnt termék régi neve: a megszűnt (410)", () => {
    expect(atiranyitasCelja(lista, "/spd/ketnevu/harmadik-neve")?.cel).toBe(
      "/hu/termek/ugyanaz",
    )
    expect(atiranyitasCelja(lista, "/spd/megszunt/mas-nev")).toEqual({
      cel: "/spd/megszunt/x",
      statusz: 410,
    })
  })

  it("nem /spd/ cím nem kap cikkszám szerinti célt", () => {
    expect(atiranyitasCelja(lista, "/pumpa/valami")).toBeNull()
    expect(atiranyitasCelja(lista, "/spl/pseudanthias_squamim/x")).toBeNull()
  })
})
