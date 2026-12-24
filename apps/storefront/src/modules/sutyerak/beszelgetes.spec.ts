import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ablakNyitva } from "@lib/sutyerak/allapot"
import { FELAD_MS, LASSU_MS } from "@lib/sutyerak/szerzodes"

import {
  alaphelyzet,
  beallitas,
  beallitasBetoltes,
  beszelgetes,
  betoltes,
  kuldes,
  leallitas,
  piszkozat,
  TAROLO_KULCS,
  torles,
  ujra,
} from "./beszelgetes"

/*
  THE CONVERSATION (card 99a83bee). WHAT TURNS THESE RED: an unanswered question travels as history; a second question goes
  out while one is in flight; a stopped or timed-out question's late answer is added; a stored conversation of a signed-in
  visitor survives a sign-out; the stored text of a question is lost at a reload.
*/

type Keres = {
  torzs: {
    kerdes: string
    elozmeny: { ki: string; szoveg: string }[]
    termek?: string
  }
  megszakitva: () => boolean
  valaszol: (torzs: unknown) => Promise<void>
  elbukik: () => Promise<void>
}

const keresek: Keres[] = []
let beallitasValasz: unknown = { be: true, belepve: false }

const ures = () => new Promise((r) => setImmediate(r))

beforeEach(() => {
  keresek.length = 0
  beallitasValasz = { be: true, belepve: false }
  window.sessionStorage.clear()
  alaphelyzet()
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method !== "POST")
        return Promise.resolve(Response.json(beallitasValasz))
      return new Promise<Response>((resolve, reject) => {
        keresek.push({
          torzs: JSON.parse(String(init.body)),
          megszakitva: () => !!init.signal?.aborted,
          valaszol: async (torzs) => {
            resolve(Response.json(torzs))
            await ures()
          },
          elbukik: async () => {
            reject(new TypeError("network"))
            await ures()
          },
        })
      })
    }),
  )
})

afterEach(() => {
  alaphelyzet()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const valasz = (szoveg: string) => ({
  allapot: "valasz",
  szoveg,
  kartyak: [],
  kollega: false,
  hatralevo: 3,
})

describe("a question and its answer", () => {
  it("sends the history without the question itself, and keeps both sides", async () => {
    expect(kuldes("  Mire jó?  ", "amin")).toBe(true)
    expect(keresek[0].torzs).toEqual({
      kerdes: "Mire jó?",
      termek: "amin",
      elozmeny: [],
    })
    await keresek[0].valaszol(valasz("Táp."))
    kuldes("Mennyi?")
    expect(keresek[1].torzs).toEqual({
      kerdes: "Mennyi?",
      elozmeny: [
        { ki: "vevo", szoveg: "Mire jó?", termek: "amin" },
        { ki: "sutyerak", szoveg: "Táp." },
      ],
    })
  })

  it("does not send a second question while one is in flight, nor an empty one", () => {
    expect(kuldes("   ")).toBe(false)
    expect(kuldes("egy")).toBe(true)
    expect(kuldes("kettő")).toBe(false)
    expect(keresek).toHaveLength(1)
  })

  it("an unanswered question does not travel as history; retry sends the same content", async () => {
    kuldes("egy", "AMIN")
    await keresek[0].elbukik()
    expect(beszelgetes.most().fuggo).toMatchObject({ fazis: "hiba" })
    ujra()
    expect(keresek[1].torzs).toEqual(keresek[0].torzs)
  })

  it("an answer of another shape reads as unavailable", async () => {
    kuldes("egy")
    await keresek[0].valaszol({ message: "boom" })
    expect(beszelgetes.most().fuggo).toMatchObject({ fazis: "hiba" })
    expect(beszelgetes.most().uzenetek).toEqual([])
  })

  it("at the limit the question stays in the field and nothing else is sent", async () => {
    piszkozat("egy")
    kuldes("egy")
    await keresek[0].valaszol({ allapot: "korlat", ki: "vendeg" })
    expect(beszelgetes.most().fuggo).toMatchObject({
      fazis: "korlat",
      ki: "vendeg",
    })
    expect(beszelgetes.most().piszkozat).toBe("egy")
    expect(kuldes("kettő")).toBe(false)
  })

  it("switched off since the page loaded: the window closes and the chat goes away", async () => {
    ablakNyitva.legyen(true)
    kuldes("egy")
    await keresek[0].valaszol({ allapot: "kikapcsolva" })
    expect(ablakNyitva.most()).toBe(false)
    expect(beallitas.most()?.be).toBe(false)
  })
})

describe("waiting and stopping", () => {
  it("changes the waiting text after a while, then gives up and ignores the late answer", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    kuldes("egy")
    vi.advanceTimersByTime(LASSU_MS - 1)
    expect(beszelgetes.most().fuggo).toMatchObject({ fazis: "var" })
    vi.advanceTimersByTime(1)
    expect(beszelgetes.most().fuggo).toMatchObject({ fazis: "lassu" })
    vi.advanceTimersByTime(FELAD_MS - LASSU_MS)
    expect(beszelgetes.most().fuggo).toMatchObject({ fazis: "hiba" })
    expect(keresek[0].megszakitva()).toBe(true)
    await keresek[0].valaszol(valasz("late"))
    expect(beszelgetes.most().uzenetek).toEqual([])
  })

  it("stop cancels the request and gives the question back", async () => {
    kuldes("egy")
    leallitas()
    expect(keresek[0].megszakitva()).toBe(true)
    expect(beszelgetes.most()).toMatchObject({
      fuggo: null,
      piszkozat: "egy",
      uzenetek: [],
    })
    await keresek[0].valaszol(valasz("late"))
    expect(beszelgetes.most().uzenetek).toEqual([])
    expect(kuldes("egy")).toBe(true)
  })
})

describe("what stays in the tab", () => {
  const reload = () => {
    const tarolt = window.sessionStorage.getItem(TAROLO_KULCS)
    alaphelyzet()
    if (tarolt) window.sessionStorage.setItem(TAROLO_KULCS, tarolt)
    betoltes()
  }

  it("the conversation survives a reload; a question without an answer comes back in the field", async () => {
    kuldes("egy")
    await keresek[0].valaszol(valasz("Táp."))
    kuldes("kettő")
    reload()
    expect(beszelgetes.most().uzenetek.map((u) => u.szoveg)).toEqual([
      "egy",
      "Táp.",
    ])
    expect(beszelgetes.most().piszkozat).toBe("kettő")
  })

  it("a broken card in the storage is dropped at the load", () => {
    window.sessionStorage.setItem(
      TAROLO_KULCS,
      JSON.stringify({
        uzenetek: [{ ki: "sutyerak", szoveg: "Táp.", kartyak: [null, {}] }],
      }),
    )
    betoltes()
    expect(beszelgetes.most().uzenetek[0].kartyak).toEqual([])
  })

  it("sign-out empties it, on screen and in the storage", async () => {
    kuldes("egy")
    await keresek[0].valaszol(valasz("Táp."))
    torles()
    expect(beszelgetes.most().uzenetek).toEqual([])
    expect(window.sessionStorage.getItem(TAROLO_KULCS)).toBeNull()
  })

  it("written while signed in, then nobody is signed in: not shown to the next person", async () => {
    beallitasValasz = { be: true, belepve: true }
    await beallitasBetoltes()
    kuldes("egy")
    await keresek[0].valaszol(valasz("Táp."))
    reload()
    beallitasValasz = { be: true, belepve: false }
    await beallitasBetoltes()
    expect(beszelgetes.most().uzenetek).toEqual([])
    expect(window.sessionStorage.getItem(TAROLO_KULCS)).toBeNull()
  })

  it("signed out elsewhere with a question on the way: it is cancelled, its late answer shows nowhere", async () => {
    beallitasValasz = { be: true, belepve: true }
    await beallitasBetoltes()
    kuldes("egy")
    beallitasValasz = { be: true, belepve: false }
    await beallitasBetoltes()
    expect(keresek[0].megszakitva()).toBe(true)
    await keresek[0].valaszol(valasz("late"))
    expect(beszelgetes.most()).toMatchObject({ uzenetek: [], fuggo: null })
    expect(window.sessionStorage.getItem(TAROLO_KULCS)).toBeNull()
    expect(kuldes("kettő")).toBe(true)
  })

  it.each([
    ["a server error", async () => new Response("", { status: 500 })],
    [
      "a network error",
      async (): Promise<Response> => {
        throw new TypeError("network")
      },
    ],
    ["a page instead of JSON", async () => new Response("<html>")],
    ["a body of another shape", async () => Response.json({})],
    // the route answers 200 with both false when it cannot reach the shop: `belepve` says nothing then
    [
      "an answer with the chat off",
      async () => Response.json({ be: false, belepve: false }),
    ],
  ])(
    "%s at an opening does not delete a signed-in visitor's conversation",
    async (_n, hibas) => {
      beallitasValasz = { be: true, belepve: true }
      await beallitasBetoltes()
      kuldes("egy")
      await keresek[0].valaszol(valasz("Táp."))
      vi.stubGlobal("fetch", vi.fn(hibas))
      await beallitasBetoltes()
      expect(beallitas.most()?.be).toBe(false)
      expect(beszelgetes.most().uzenetek).toHaveLength(2)
      expect(window.sessionStorage.getItem(TAROLO_KULCS)).not.toBeNull()
    },
  )

  it("a guest's conversation stays after signing in", async () => {
    await beallitasBetoltes()
    kuldes("egy")
    await keresek[0].valaszol(valasz("Táp."))
    beallitasValasz = { be: true, belepve: true }
    await beallitasBetoltes()
    expect(beszelgetes.most().uzenetek).toHaveLength(2)
  })

  it("a storage that throws does not stop the conversation", async () => {
    const tilos = () => {
      throw new Error("blocked")
    }
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(tilos)
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(tilos)
    betoltes()
    kuldes("egy")
    await keresek[0].valaszol(valasz("Táp."))
    expect(beszelgetes.most().uzenetek).toHaveLength(2)
    vi.restoreAllMocks()
  })
})

describe("the setting of the route", () => {
  it.each([
    ["a missing route", new Response("not found", { status: 404 })],
    ["a page instead of JSON", new Response("<html>", { status: 200 })],
  ])("%s means the chat is off", async (_n, valasz) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => valasz),
    )
    await beallitasBetoltes()
    expect(beallitas.most()).toEqual({ be: false, belepve: false })
  })
})
