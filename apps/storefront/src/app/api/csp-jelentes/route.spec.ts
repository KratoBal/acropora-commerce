// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

import { cspOsszesito, cspSzamol, ujCspSzamlalo } from "@lib/util/csp-jelentes"

import { GET, POST } from "./route"

/**
 * A CSP-JELENTES VEGPONT (barracuda eles elotti lista 4.2). MI PIROSIT: ha egy sertes nem kerulne a naploba (a Report-Only tovabbra is adat nelkul menne); ha a sor URL-t, lekerdezest, tokent
 * vagy suti-erteket vinne (a `/rendeles-fizetese/<token>` oldalrol jovo jelentes); ha ervenytelen vagy tul nagy torzs is naplo-sort irna; ha a ket bongeszo-alak (regi report-uri, Reporting API)
 * barmelyike nem menne at.
 */
const keres = (torzs: string, tipus = "application/csp-report") =>
  new NextRequest("http://localhost/api/csp-jelentes", {
    method: "POST",
    body: torzs,
    headers: { "content-type": tipus },
  })

afterEach(() => vi.restoreAllMocks())

const REGI = {
  "csp-report": {
    "document-uri":
      "https://shop.example.invalid/hu/rendeles-fizetese/TITKOS-TOKEN?code=abc#x",
    "violated-directive": "img-src 'self'",
    "effective-directive": "img-src",
    "blocked-uri": "https://kep.example.invalid/privat/utvonal.png?kulcs=1",
    "source-file": "https://shop.example.invalid/_next/static/chunk.js?v=1",
    disposition: "report",
    "line-number": 12,
  },
}

describe("POST /api/csp-jelentes", () => {
  it("a regi (report-uri) alak: 204, egy sor, csak a laptipus, az origin es az iranyelv; se token, se lekerdezes, se utvonal", async () => {
    const naplo = vi.spyOn(console, "log").mockImplementation(() => {})
    const valasz = await POST(keres(JSON.stringify(REGI)))
    expect(valasz.status).toBe(204)
    expect(naplo).toHaveBeenCalledTimes(1)
    const sor = naplo.mock.calls[0]![0] as string
    expect(JSON.parse(sor)).toEqual({
      csp: 1,
      d: "img-src",
      b: "https://kep.example.invalid",
      f: "https://shop.example.invalid",
      t: "rendeles",
      m: "report",
    })
    for (const tiltott of [
      "TITKOS",
      "code=",
      "privat",
      "utvonal",
      "kulcs",
      "chunk",
    ])
      expect(sor).not.toContain(tiltott)
  })

  it("a Reporting API alak (Chrome): egy tomb, a csp-violation elemek mennek, a tobbi nem", async () => {
    const naplo = vi.spyOn(console, "log").mockImplementation(() => {})
    const torzs = [
      {
        type: "csp-violation",
        body: {
          documentURL: "https://shop.example.invalid/hu/cart",
          effectiveDirective: "script-src-elem",
          blockedURL: "inline",
          disposition: "enforce",
        },
      },
      { type: "deprecation", body: { id: "x" } },
      {
        type: "csp-violation",
        body: {
          documentURL: "https://shop.example.invalid/hu",
          effectiveDirective: "connect-src",
          blockedURL: "https://a.example.invalid/x",
        },
      },
    ]
    const valasz = await POST(
      keres(JSON.stringify(torzs), "application/reports+json"),
    )
    expect(valasz.status).toBe(204)
    expect(naplo.mock.calls.map((c) => JSON.parse(c[0] as string))).toEqual([
      {
        csp: 1,
        d: "script-src-elem",
        b: "inline",
        f: null,
        t: "kosar",
        m: "enforce",
      },
      {
        csp: 1,
        d: "connect-src",
        b: "https://a.example.invalid",
        f: null,
        t: "kezdolap",
        m: "report",
      },
    ])
  })

  it("ervenytelen torzsre 400, es nincs naplosor", async () => {
    const naplo = vi.spyOn(console, "log").mockImplementation(() => {})
    for (const torzs of [
      "nem json",
      "{}",
      "[]",
      JSON.stringify({ "csp-report": { "effective-directive": "<script>" } }),
      JSON.stringify({ "csp-report": { "document-uri": "x" } }),
      JSON.stringify([{ type: "network-error", body: {} }]),
    ])
      expect((await POST(keres(torzs))).status, torzs).toBe(400)
    expect(naplo).not.toHaveBeenCalled()
  })

  it("a tul nagy torzsre 413, a tartalom beolvasasa nelkul", async () => {
    const naplo = vi.spyOn(console, "log").mockImplementation(() => {})
    const nagy = JSON.stringify({
      "csp-report": {
        "effective-directive": "img-src",
        "blocked-uri": "x".repeat(5000),
      },
    })
    expect((await POST(keres(nagy))).status).toBe(413)
    expect(naplo).not.toHaveBeenCalled()
  })

  it("a naplosorok szama percenkent korlatos: a keret folott csendben eldobja (204), a kovetkezo percben ujra ir", async () => {
    const { cspKeret, CSP_PERCENKENT } = await import("@lib/util/csp-jelentes")
    const allapot = { perc: 0, db: 0 }
    const t0 = 1_800_000_000_000
    let beengedett = 0
    for (let i = 0; i < CSP_PERCENKENT + 25; i++)
      if (cspKeret(t0, allapot)) beengedett++
    expect(beengedett).toBe(CSP_PERCENKENT)
    expect(cspKeret(t0 + 59_000, allapot)).toBe(false)
    expect(cspKeret(t0 + 61_000, allapot)).toBe(true)
  })

  it("a vegpont a keret folott 204-et ad, de nem naploz", async () => {
    const naplo = vi.spyOn(console, "log").mockImplementation(() => {})
    const { CSP_PERCENKENT } = await import("@lib/util/csp-jelentes")
    const statuszok = new Set<number>()
    for (let i = 0; i < CSP_PERCENKENT + 10; i++)
      statuszok.add((await POST(keres(JSON.stringify(REGI)))).status)
    expect(Array.from(statuszok)).toEqual([204])
    expect(naplo.mock.calls.length).toBeLessThanOrEqual(CSP_PERCENKENT)
  })
})

/**
 * THE COUNTS (acrobot 78759). WHAT TURNS RED: a received report that is not counted (also one over the log limit); an enforced one counted as report-only; an origin, page or sender-chosen
 * text in the public answer; a start time that is the module's and not the process's.
 */
describe("GET /api/csp-jelentes", () => {
  const jelentes = (d: string, disposition = "report") =>
    JSON.stringify({
      "csp-report": {
        ...REGI["csp-report"],
        "effective-directive": d,
        disposition,
      },
    })
  const allas = async () => (await GET()).json()

  it("counts what the POST received, by mode and directive, and says nothing of where it came from", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {})
    const elotte = await allas()
    await POST(keres(jelentes("font-src")))
    await POST(keres(jelentes("font-src")))
    await POST(keres(jelentes("frame-src", "enforce")))
    await POST(keres("nem json"))
    const utana = await allas()
    expect(utana.report_only.total - elotte.report_only.total).toBe(2)
    expect(utana.report_only.by_directive["font-src"]).toBe(2)
    expect(utana.enforced.total - elotte.enforced.total).toBe(1)
    expect(utana.enforced.by_directive["frame-src"]).toBe(1)
    expect(utana.report_only.by_directive["frame-src"]).toBeUndefined()
    expect(Object.keys(utana).sort()).toEqual([
      "enforced",
      "not_logged",
      "report_only",
      "since",
    ])
    expect(JSON.stringify(utana)).not.toMatch(/example|rendeles|TITKOS|http/)
  })

  it("the answer is not cached", async () => {
    expect((await GET()).headers.get("cache-control")).toBe("no-store")
  })

  it("a report the log limit dropped is counted, and said", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {})
    const { CSP_PERCENKENT } = await import("@lib/util/csp-jelentes")
    const elotte = await allas()
    // twice the limit and more: the test may straddle a minute, and still some are dropped
    const n = 2 * CSP_PERCENKENT + 10
    for (let i = 0; i < n; i++) await POST(keres(jelentes("media-src")))
    const utana = await allas()
    expect(utana.report_only.by_directive["media-src"]).toBe(n)
    expect(utana.not_logged).toBeGreaterThan(elotte.not_logged)
  })

  it("a directive name the sender made up is counted as `egyeb`: it neither grows the memory nor reaches the answer", () => {
    const szamlalo = ujCspSzamlalo()
    for (const d of ["valami-kitalalt", "masik-kitalalt", "img-src"])
      cspSzamol(
        { d, b: "inline", f: null, t: "kosar", m: "report" },
        true,
        szamlalo,
      )
    expect(cspOsszesito(szamlalo).report_only).toEqual({
      total: 3,
      by_directive: { egyeb: 2, "img-src": 1 },
    })
  })

  it("`since` is the process start, not the first request", () => {
    vi.spyOn(process, "uptime").mockReturnValue(3600)
    const since = Date.parse(cspOsszesito().since)
    expect(Math.abs(Date.now() - 3_600_000 - since)).toBeLessThan(1000)
  })
})
