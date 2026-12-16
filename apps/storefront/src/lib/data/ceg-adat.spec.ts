import { beforeEach, describe, expect, it, vi } from "vitest"

const fejlec = vi.hoisted(() => ({ ip: "198.51.100.7" as string | null }))
vi.mock("next/headers", () => ({
  headers: async () => ({
    get: (n: string) => (n === "x-real-ip" ? fejlec.ip : null),
  }),
}))
vi.mock("@lib/config", () => ({
  BOLT_CIME: "https://bolt.test",
  BOLT_KULCS: "pk_test",
}))
vi.mock("./cookies", () => ({
  getAuthHeaders: async () => ({ authorization: "Bearer vevo" }),
}))
const korlat = vi.hoisted(() => ({ engedelyez: true, kulcsok: [] as string[] }))
vi.mock("@lib/data/megosztott-korlat", () => ({
  megosztottKorlat: () => ({
    allow: async (kulcs: string) => (
      korlat.kulcsok.push(kulcs),
      korlat.engedelyez
    ),
  }),
}))

import { latogatoLenyomat } from "@lib/util/latogato-lenyomat"
import { cegAdatKereses } from "./ceg-adat"

const hivasok: {
  ut: string
  auth?: string
  kulcs?: string
  latogato?: string
}[] = []
let valasz: { status: number; body: unknown }
beforeEach(() => {
  hivasok.length = 0
  korlat.engedelyez = true
  korlat.kulcsok = []
  fejlec.ip = "198.51.100.7"
  valasz = {
    status: 200,
    body: {
      status: "found",
      name: "Minta Kft.",
      address: {
        postal_code: "1111",
        city: "Budapest",
        line1: "Minta utca 7.",
      },
    },
  }
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const h = init.headers as Record<string, string>
      hivasok.push({
        ut: url.replace("https://bolt.test", ""),
        auth: h.authorization,
        kulcs: h["x-publishable-api-key"],
        latogato: h["x-acropora-visitor"],
      })
      return new Response(JSON.stringify(valasz.body), {
        status: valasz.status,
      })
    }),
  )
})

/**
 * A CEG ADATAI AZ ADOSZAMBOL, A KIRAKAT SZERVER-MUVELETE (acrobot 75504). MI PIROSIT: ha egy elgepelt szamra hivas indulna a bolt fele; ha a latogato korlatja nem fogna (a hivas a korlat utan is megy); ha a korlat kulcsa
 * nem a latogato cime; ha a hivas a nyers, kotojeles szamot visz a boltnak a nyolcjegyu torzs helyett; ha a belepett vevo tokenje nem megy a hivassal (a bolt a vevo kulcsat nem ismerne); ha a bolt hibaja,
 * foglalt vagy furcsa valasza talalatnak latszana.
 */
describe("cegAdatKereses", () => {
  it("asks the shop with the bare core, the visitor's token and the publishable key, and gives the company", async () => {
    const r = await cegAdatKereses("10773381-2-44")
    expect(r).toEqual({
      status: "found",
      nev: "Minta Kft.",
      cim: { iranyitoszam: "1111", varos: "Budapest", utca: "Minta utca 7." },
    })
    expect(hivasok).toEqual([
      {
        ut: "/store/tax-lookup?tax_number=10773381",
        auth: "Bearer vevo",
        kulcs: "pk_test",
        latogato: latogatoLenyomat("198.51.100.7"),
      },
    ])
    // the visitor key is a hash of the address, never the address itself
    expect(hivasok[0]!.latogato).toMatch(/^[a-f0-9]{32}$/)
    expect(hivasok[0]!.latogato).not.toContain("198")
  })

  it("with no proxy address no visitor key goes along", async () => {
    fejlec.ip = null
    await cegAdatKereses("10773381")
    expect(hivasok[0]!.latogato).toBeUndefined()
  })

  it("a malformed number never reaches the shop or the limit", async () => {
    expect(await cegAdatKereses("10773382")).toEqual({ status: "nincs" })
    expect(await cegAdatKereses("")).toEqual({ status: "nincs" })
    expect(hivasok).toEqual([])
    expect(korlat.kulcsok).toEqual([])
  })

  it("the visitor's limit is by the proxy's address, and a refused try asks nothing", async () => {
    await cegAdatKereses("10773381")
    expect(korlat.kulcsok).toEqual(["198.51.100.7"])
    korlat.engedelyez = false
    expect(await cegAdatKereses("10773381")).toEqual({ status: "nincs" })
    expect(hivasok).toHaveLength(1)
  })

  it("with no proxy address there is no shared key and no limit (the shop's own limits stand)", async () => {
    fejlec.ip = null
    korlat.engedelyez = false
    expect(await cegAdatKereses("10773381")).toMatchObject({ status: "found" })
    expect(korlat.kulcsok).toEqual([])
  })

  it("the shop's error, a busy answer, not_found or an odd body is nincs", async () => {
    for (const v of [
      { status: 500, body: {} },
      { status: 400, body: { type: "invalid_data" } },
      { status: 200, body: { status: "busy" } },
      { status: 200, body: { status: "not_found" } },
      { status: 200, body: null },
    ]) {
      valasz = v
      expect(await cegAdatKereses("10773381")).toEqual({ status: "nincs" })
    }
  })
})
