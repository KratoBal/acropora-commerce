// @vitest-environment node
import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const listProducts = vi.fn()
vi.mock("@lib/config", () => ({
  BOLT_CIME: "https://bolt.test",
  BOLT_KULCS: "pk_test",
}))
vi.mock("@lib/data/products", () => ({
  listProducts: (...a: unknown[]) => listProducts(...a),
}))

import {
  SUTYERAK_FEJLEC,
  SUTYERAK_SUTI,
  vendegSuti,
  vendegSutibol,
} from "@lib/sutyerak/alairas"
import { elozmenyKuldeshez, valaszOlvas } from "@lib/sutyerak/szerzodes"

import { GET as egyBeszelgetes } from "./beszelgetesek/[id]/route"
import { GET as beszelgetesek } from "./beszelgetesek/route"
import { GET, POST } from "./route"

/**
 * SUTYERAK UTJA (kartya 99a83bee), a bolt hattere helyett egy allvannyal. MI PIROSIT: a vevo szava a naploban vagy egy webcimben; egy idegen lap, ami a mi koltsegunkre kerdez;
 * egy vendeg, aki minden kerdesnel uj azonositot kap; egy hatter-hiba, ami technikai hibakent er az ablakig; a kartyak rossz sorrendben, vagy egy hianyzo termek, ami elviszi a valaszt.
 */
const TITOK = "proba-titok"
const SZO = "ametisztkek"
const eredetiFetch = globalThis.fetch
let hivasok: { cim: string; init: RequestInit }[]
let naplo: string[]

const hatter = (valasz: unknown, status = 200) => {
  globalThis.fetch = vi.fn(async (cim: string, init: RequestInit) => {
    hivasok.push({ cim, init })
    if (valasz instanceof Error) throw valasz
    return typeof valasz === "string"
      ? new Response(valasz, { status })
      : Response.json(valasz, { status })
  }) as never
}
const VALASZ = {
  status: "answer",
  answer: "Az ára 29 990 Ft.",
  colleague: false,
  left: 9,
  product_handles: [],
}

beforeEach(() => {
  vi.stubEnv("STOREFRONT_REVALIDATE_SECRET", TITOK)
  hivasok = []
  naplo = []
  for (const szint of ["log", "info", "warn", "error"] as const)
    vi.spyOn(console, szint).mockImplementation(
      (...a) => void naplo.push(a.map(String).join(" ")),
    )
  listProducts.mockReset()
  hatter(VALASZ)
})
afterEach(() => {
  globalThis.fetch = eredetiFetch
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const keres = (
  torzs: unknown = { kerdes: `Mennyibe kerül? ${SZO}`, elozmeny: [] },
  fejlec: Record<string, string> = {},
) =>
  new NextRequest("https://shop.test/api/sutyerak", {
    method: "POST",
    body: typeof torzs === "string" ? torzs : JSON.stringify(torzs),
    headers: {
      "content-type": "application/json",
      host: "shop.test",
      origin: "https://shop.test",
      "x-real-ip": "203.0.113.7",
      ...fejlec,
    },
  })
const kuldott = () => ({
  cim: hivasok[0]!.cim,
  fejlec: hivasok[0]!.init.headers as Record<string, string>,
  torzs: JSON.parse(String(hivasok[0]!.init.body ?? "null")),
})

describe("POST /api/sutyerak", () => {
  it("a kerdest a hatter alakjaban, alairva kuldi, a valaszt a szerzodes alakjaban adja", async () => {
    const valasz = await POST(
      keres({
        kerdes: "Kapható?",
        elozmeny: [
          { ki: "vevo", szoveg: "Szia", termek: "amin" },
          { ki: "sutyerak", szoveg: "Szia!" },
        ],
        termek: "amin",
      }),
    )
    expect(await valasz.json()).toEqual({
      allapot: "valasz",
      szoveg: "Az ára 29 990 Ft.",
      kartyak: [],
      kollega: false,
      hatralevo: 9,
      beszelgetes: null,
    })
    expect(valasz.headers.get("cache-control")).toBe("no-store")
    const { cim, fejlec, torzs } = kuldott()
    expect(cim).toBe("https://bolt.test/store/sutyerak/questions")
    expect(torzs).toEqual({
      message: "Kapható?",
      history: [
        { role: "user", content: "Szia", viewing: "amin" },
        { role: "assistant", content: "Szia!" },
      ],
      viewing: "amin",
    })
    expect(fejlec["x-publishable-api-key"]).toBe("pk_test")
    expect(fejlec[SUTYERAK_FEJLEC]).toMatch(
      /^\d{10}\.[a-f0-9]{32}\.[a-f0-9]{32}\.[a-f0-9]{64}$/,
    )
    // a latogato cime maga nem megy tovabb
    expect(JSON.stringify(hivasok)).not.toContain("203.0.113.7")
  })

  it("az elso valasznal kap sutit, es onnantol ugyanaz a vendeg; idegen sutit nem fogadunk el", async () => {
    const elso = await POST(keres())
    const suti = elso.cookies.get(SUTYERAK_SUTI)!
    expect(suti).toMatchObject({ httpOnly: true, sameSite: "lax" })
    const vendeg = vendegSutibol(TITOK, suti.value)
    expect(kuldott().fejlec[SUTYERAK_FEJLEC]!.split(".")[1]).toBe(vendeg)

    hivasok = []
    const masodik = await POST(
      keres(undefined, { cookie: `${SUTYERAK_SUTI}=${suti.value}` }),
    )
    expect(kuldott().fejlec[SUTYERAK_FEJLEC]!.split(".")[1]).toBe(vendeg)
    expect(masodik.cookies.get(SUTYERAK_SUTI)).toBeUndefined()

    hivasok = []
    const hamis = "a".repeat(32)
    await POST(
      keres(undefined, {
        cookie: `${SUTYERAK_SUTI}=${vendegSuti("masik", hamis)}`,
      }),
    )
    expect(kuldott().fejlec[SUTYERAK_FEJLEC]!.split(".")[1]).not.toBe(hamis)
  })

  it("a megorzott beszelgetes azonositoja oda-vissza megy", async () => {
    hatter({ ...VALASZ, conversation: "sutcon_1" })
    const torzs = { kerdes: "Kapható?", elozmeny: [], beszelgetes: "sutcon_1" }
    expect(await (await POST(keres(torzs))).json()).toMatchObject({
      beszelgetes: "sutcon_1",
    })
    expect(kuldott().torzs.conversation).toBe("sutcon_1")
  })

  it("a belepett vevo tokenje a hatterhez megy", async () => {
    await POST(keres(undefined, { cookie: "_medusa_jwt=tok" }))
    expect(kuldott().fejlec.authorization).toBe("Bearer tok")
  })

  it.each([
    [
      { status: "limit", who: "guest" },
      { allapot: "korlat", ki: "vendeg" },
    ],
    [
      { status: "limit", who: "all_guests" },
      { allapot: "korlat", ki: "mindenki" },
    ],
    [
      { status: "limit", who: "customer" },
      { allapot: "korlat", ki: "vevo" },
    ],
    [{ status: "off" }, { allapot: "kikapcsolva" }],
    [{ status: "unavailable" }, { allapot: "nem_elerheto" }],
    [{ furcsa: 1 }, { allapot: "nem_elerheto" }],
    ["<html>", { allapot: "nem_elerheto" }],
    [new Error(`fetch failed ${SZO}`), { allapot: "nem_elerheto" }],
  ])("a hatter %j valasza: %j, suti nelkul", async (kapott, vart) => {
    hatter(kapott)
    const valasz = await POST(keres())
    expect([valasz.status, await valasz.json()]).toEqual([200, vart])
    expect(valaszOlvas(vart)).toEqual(vart)
    expect(valasz.cookies.get(SUTYERAK_SUTI)).toBeUndefined()
    expect(naplo.join("\n")).not.toContain(SZO)
  })

  it("a hatter hibaja allapotkoddal kerul a naploba, a vevo szava nelkul", async () => {
    hatter({ message: `rossz: ${SZO}` }, 400)
    expect(await (await POST(keres())).json()).toEqual({
      allapot: "nem_elerheto",
    })
    expect(naplo).toEqual(["[sutyerak] a hatter nem fogadta a kerdest: 400"])
  })

  it("idegen lap, hibas torzs es tul nagy torzs nem jut a hatterig", async () => {
    const esetek: [NextRequest, number][] = [
      [keres(undefined, { origin: "https://masik.test" }), 403],
      [keres("{"), 400],
      [keres({ kerdes: "Szia" }), 400],
      [keres("a".repeat(400 * 1024 + 1)), 413],
    ]
    for (const [k, allapot] of esetek)
      expect((await POST(k)).status).toBe(allapot)
    expect(hivasok).toEqual([])
  })

  it("a leghosszabb beszelgetes is atfer, magyar betukkel", async () => {
    const elozmeny = elozmenyKuldeshez(
      Array.from({ length: 30 }, () => ({
        ki: "sutyerak" as const,
        szoveg: "ő".repeat(9000),
        termek: "ű".repeat(300),
      })),
    )
    const valasz = await POST(keres({ kerdes: "ő".repeat(1000), elozmeny }))
    expect(valasz.status).toBe(200)
  })

  it("titok nelkul ki van kapcsolva", async () => {
    vi.stubEnv("STOREFRONT_REVALIDATE_SECRET", "")
    expect(await (await POST(keres())).json()).toEqual({
      allapot: "kikapcsolva",
    })
    expect(hivasok).toEqual([])
  })

  it("a kartyak a valasz sorrendjeben jonnek, a hianyzo termek kimarad, a hiba nem viszi el a valaszt", async () => {
    hatter({ ...VALASZ, product_handles: ["b", "nincs", "a"] })
    listProducts.mockResolvedValue({
      response: {
        products: ["a", "b"].map((handle) => ({ handle, title: handle })),
      },
    })
    const valasz = await (await POST(keres())).json()
    expect(valasz.kartyak.map((k: { handle: string }) => k.handle)).toEqual([
      "b",
      "a",
    ])
    expect(listProducts.mock.calls[0]![0].queryParams).toMatchObject({
      handle: ["b", "nincs", "a"],
      limit: 3,
    })

    listProducts.mockRejectedValue(new Error("bolt"))
    expect(await (await POST(keres())).json()).toMatchObject({
      allapot: "valasz",
      kartyak: [],
    })
  })
})

describe("GET /api/sutyerak", () => {
  const olvas = async () =>
    (await GET(new NextRequest("https://shop.test/api/sutyerak"))).json()

  it("be csak akkor, ha a hatter azt mondja, es van titok", async () => {
    hatter({ enabled: true, signed_in: true })
    expect(await olvas()).toEqual({ be: true, belepve: true })
    vi.stubEnv("STOREFRONT_REVALIDATE_SECRET", "")
    expect(await olvas()).toMatchObject({ be: false })
    vi.stubEnv("STOREFRONT_REVALIDATE_SECRET", TITOK)
    for (const rossz of [{ enabled: false }, "<html>", new Error("nincs")]) {
      hatter(rossz)
      expect(await olvas()).toEqual({ be: false, belepve: false })
    }
  })
})

describe("a korabbi beszelgetesek", () => {
  const ker = (ut: string) =>
    new NextRequest(`https://shop.test/api/sutyerak/beszelgetesek${ut}`, {
      headers: { cookie: "_medusa_jwt=tok" },
    })
  const egy = (id: string) =>
    egyBeszelgetes(ker(`/${id}`), { params: Promise.resolve({ id }) })

  it("a lista a belepett vevo neveben jon, hibanal ures", async () => {
    hatter({
      conversations: [
        { id: "sutcon_1", title: "Szia", last_at: "2026-12-24T16:00:00.000Z" },
      ],
    })
    const valasz = await beszelgetesek(ker(""))
    expect(await valasz.json()).toEqual({
      beszelgetesek: [
        { id: "sutcon_1", cim: "Szia", mikor: "2026-12-24T16:00:00.000Z" },
      ],
    })
    expect(valasz.headers.get("cache-control")).toBe("no-store")
    expect(kuldott().cim).toBe("https://bolt.test/store/customers/me/sutyerak")
    expect(kuldott().fejlec.authorization).toBe("Bearer tok")
    hatter({ message: "Unauthorized" }, 401)
    expect(await (await beszelgetesek(ker(""))).json()).toEqual({
      beszelgetesek: [],
    })
  })

  it("egy beszelgetes az ablak uzeneteikent jon, a mase 404", async () => {
    hatter({ turns: [{ question: "Szia", answer: "Szia!", at: "x" }] })
    expect(await (await egy("a/../b")).json()).toEqual({
      uzenetek: [
        { ki: "vevo", szoveg: "Szia" },
        { ki: "sutyerak", szoveg: "Szia!" },
      ],
    })
    expect(kuldott().cim).toBe(
      "https://bolt.test/store/customers/me/sutyerak/a%2F..%2Fb",
    )
    for (const [allapot, vart] of [
      [404, 404],
      [401, 404],
      [500, 502],
    ] as const) {
      hatter({}, allapot)
      expect((await egy("sutcon_1")).status).toBe(vart)
    }
  })
})
