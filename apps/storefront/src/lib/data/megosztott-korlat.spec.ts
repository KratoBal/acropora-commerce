import Redis from "ioredis"
import { afterAll, describe, expect, it } from "vitest"

import {
  type KorlatTar,
  CSUSZO_ABLAK_SZKRIPT,
  VISSZAADAS_SZKRIPT,
  korlatKulcs,
  korlatTitok,
  megosztottKorlatTarral,
} from "./megosztott-korlat"

/**
 * A KIRAKAT MEGOSZTOTT KORLATJA (V1 K18, d707cf5f 5. pont). MI PIROSIT: ha Redis es titok mellett nem a tarban szamol; ha a kulcsban
 * olvashatoan all a latogato IP-je, vagy a backend kulcs-elotagjaval utkozik; ha a tar hibajara a latogato elutasitast kap ahelyett,
 * hogy memoriaban szamolna; ha titok vagy Redis nelkul nem a mai memoria-korlat dont. Minden ertek kitalalt.
 */
const titok = korlatTitok({
  STOREFRONT_REVALIDATE_SECRET: "proba-titok",
} as never)!
const opts = { max: 2, ablakMs: 60_000 }

const tar = (valaszok: (number | Error)[]) => {
  const hivasok: unknown[][] = []
  const t: KorlatTar = {
    eval: async (...args) => {
      hivasok.push(args)
      const v = valaszok.shift()
      if (v instanceof Error) throw v
      return v
    },
  }
  return { t, hivasok }
}

describe("megosztottKorlatTarral", () => {
  it("Redis es titok mellett a tarban szamol: a szkript, a kulcs, az ablak es a keret megy at, a valasz dont", async () => {
    const { t, hivasok } = tar([1, 0])
    const k = megosztottKorlatTarral("hirlevel", opts, () => t, titok)
    expect(await k.allow("203.0.113.7")).toBe(true)
    expect(await k.allow("203.0.113.7")).toBe(false)
    const [szkript, kulcsok, kulcs, most, ablak, max] = hivasok[0]!
    expect([szkript, kulcsok, most, ablak, max]).toEqual([
      CSUSZO_ABLAK_SZKRIPT,
      1,
      -1,
      60_000,
      2,
    ])
    expect(kulcs).toBe(korlatKulcs(titok, "hirlevel", "203.0.113.7"))
  })

  it("egy proba ott adhato vissza, ahol szamolt: a tarban a tarbol, memoriaban a memoriabol; elutasitott proba semmit nem ad vissza", async () => {
    const { t, hivasok } = tar([1, 1, 0])
    const k = megosztottKorlatTarral("belepes", opts, () => t, titok)
    const elso = await k.vesz("a")
    expect(elso.szabad).toBe(true)
    await elso.visszaad()
    expect(hivasok[1]).toEqual([
      VISSZAADAS_SZKRIPT,
      1,
      korlatKulcs(titok, "belepes", "a"),
    ])
    const elutasitott = await k.vesz("a")
    expect(elutasitott.szabad).toBe(false)
    await elutasitott.visszaad()
    expect(hivasok).toHaveLength(3)

    const m = megosztottKorlatTarral("belepes", opts, () => null, titok)
    for (let i = 0; i < 5; i++) {
      const proba = await m.vesz("a", 1000)
      expect(proba.szabad).toBe(true)
      await proba.visszaad()
    }
    await m.vesz("a", 1000)
    await m.vesz("a", 1000)
    expect((await m.vesz("a", 1000)).szabad).toBe(false)
  })

  it("ha a visszaadas hibazik, a hivo nem kap hibat", async () => {
    const { t } = tar([1, new Error("ECONNREFUSED")])
    const k = megosztottKorlatTarral("belepes-hiba", opts, () => t, titok)
    await expect((await k.vesz("a")).visszaad()).resolves.toBeUndefined()
  })

  it("a kulcs sajat elotag, a nev olvashato, az IP nem", () => {
    const kulcs = korlatKulcs(titok, "jelszo-visszaallitas", "203.0.113.7")
    expect(kulcs).toMatch(
      /^acr:kirakat-korlat:jelszo-visszaallitas:[0-9a-f]{64}$/,
    )
    expect(kulcs).not.toContain("203.0.113.7")
    expect(kulcs.startsWith("acr:rate-limit:")).toBe(false)
    // masik titokkal masik kulcs: a titok nelkul nem visszafejtheto, melyik IP probalkozott
    expect(
      korlatKulcs(
        korlatTitok({ STOREFRONT_REVALIDATE_SECRET: "masik" } as never)!,
        "jelszo-visszaallitas",
        "203.0.113.7",
      ),
    ).not.toBe(kulcs)
  })

  it("ha a tar hibazik, a probalkozas memoriaban szamol: nem tilt le senkit hibabol, de a memoria-keret tovabbra is all", async () => {
    const { t } = tar([
      new Error("ECONNREFUSED"),
      new Error("ECONNREFUSED"),
      new Error("ECONNREFUSED"),
    ])
    const k = megosztottKorlatTarral("hirlevel", opts, () => t, titok)
    expect([
      await k.allow("a", 1000),
      await k.allow("a", 1000),
      await k.allow("a", 1000),
    ]).toEqual([true, true, false])
  })

  it("ha a tar nem valaszol a hataridoig, a probalkozas memoriaban szamol, a latogato nem var ra (barracuda, #1101)", async () => {
    const megakad: KorlatTar = { eval: () => new Promise(() => undefined) }
    const k = megosztottKorlatTarral("hirlevel", opts, () => megakad, titok, 20)
    const kezdet = Date.now()
    expect([
      await k.allow("a", 1000),
      await k.allow("a", 1000),
      await k.allow("a", 1000),
    ]).toEqual([true, true, false])
    expect(Date.now() - kezdet).toBeLessThan(1_000)
  })

  it("Redis vagy titok nelkul a mai memoria-korlat dont, szinkron, a tarhoz nem nyul", () => {
    const { t, hivasok } = tar([1, 1, 1])
    for (const k of [
      megosztottKorlatTarral("hirlevel", opts, () => null, titok),
      megosztottKorlatTarral("hirlevel", opts, () => t, null),
    ]) {
      expect([
        k.allow("a", 1000),
        k.allow("a", 1000),
        k.allow("a", 1000),
      ]).toEqual([true, true, false])
    }
    expect(hivasok).toEqual([])
    expect(korlatTitok({} as never)).toBeNull()
  })
})

/*
  VALODI REDISEN (env-kapu: KIRAKAT_KORLAT_REDIS_URL; a CI-ben nincs Redis, ott kihagyodik). MI PIROSIT: ha ket kulon korlat-peldany (ket
  folyamat) nem egy kozos szamot lat; ha a szkript a keret felett is enged; ha a kulcs nem jar le az ablakkal.
*/
const redisUrl = process.env.KIRAKAT_KORLAT_REDIS_URL
describe.skipIf(!redisUrl)("megosztott korlat valodi Redisen", () => {
  const kliens = redisUrl ? new Redis(redisUrl) : null
  afterAll(async () => {
    await kliens?.quit()
  })

  it("ket peldany egy kozos keretet lat, a keret folott elutasit, a kulcs lejar az ablakkal", async () => {
    const nev = `proba-${Date.now()}`
    const elso = megosztottKorlatTarral(
      nev,
      { max: 3, ablakMs: 5_000 },
      () => kliens,
      titok,
    )
    const masodik = megosztottKorlatTarral(
      nev,
      { max: 3, ablakMs: 5_000 },
      () => kliens,
      titok,
    )
    const valaszok = [
      await elso.allow("198.51.100.9"),
      await masodik.allow("198.51.100.9"),
      await elso.allow("198.51.100.9"),
      await masodik.allow("198.51.100.9"),
    ]
    expect(valaszok).toEqual([true, true, true, false])
    expect(await elso.allow("198.51.100.10")).toBe(true)
    const pttl = await kliens!.pttl(korlatKulcs(titok, nev, "198.51.100.9"))
    expect(pttl).toBeGreaterThan(0)
    expect(pttl).toBeLessThanOrEqual(5_000)
  })

  it("a visszaadott proba helye ujra szabad, a tobbi all", async () => {
    const k = megosztottKorlatTarral(
      `proba-vissza-${Date.now()}`,
      { max: 2, ablakMs: 5_000 },
      () => kliens,
      titok,
    )
    await k.vesz("198.51.100.9")
    for (let i = 0; i < 4; i++) {
      const proba = await k.vesz("198.51.100.9")
      expect(proba.szabad).toBe(true)
      await proba.visszaad()
    }
    expect((await k.vesz("198.51.100.9")).szabad).toBe(true)
    expect((await k.vesz("198.51.100.9")).szabad).toBe(false)
  })
})
