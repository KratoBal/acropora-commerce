// NINCS `server-only` IMPORT, szandekosan (mint a `kosar-foglalas-lekerdezes.ts`): csak "use server" fajlok es egy API-utvonal hivjak,
// tehat kliens-csomagba nem kerul; a `server-only` viszont minden specet buktatna, ami ezeket az adatfajlokat betolti.
import { createHmac, randomUUID } from "node:crypto"
import Redis from "ioredis"

import {
  sebessegKorlat,
  type SebessegKorlat,
} from "@lib/util/hirlevel-feliratkozas"

/**
 * A KIRAKAT LATOGATONKENTI KORLATJA, MEGOSZTOTT TARBAN (V1 K18, d707cf5f 5. pont: "elesre Redis-alapu kell, tobb peldanynal es
 * ujrainditaskor is"). A memoriaban szamolo `sebessegKorlat` ujrainditaskor nullazodik, tobb peldanynal peldanyonkent szamol. Ha a
 * kirakatnak van `REDIS_URL`-je (acrobot 74789: a teszt kirakat ugyanazt a Redist eri el, mint a backend; az eles kulon Redist kap),
 * a korlat ott szamol, egy atomi lepesben, ugyanazzal a csuszo-ablak szaballyal, mint a backend (`modules/rate-limit/store.ts`).
 *
 * A KULCS SAJAT ELOTAG (`acr:kirakat-korlat:`, a backend `acr:rate-limit:` kulcsaival nem utkozik) es HMAC: a latogato IP-je
 * szemelyes adat, a Redisben nem all olvashatoan. A titok a `STOREFRONT_REVALIDATE_SECRET`-bol, sajat cimkevel (uj titok nem kell;
 * a csere csak ezeket a rovid eletu szamlalokat nullazza). Redis vagy titok nelkul, es ha a Redis egy probalkozasnal hibazik, a
 * korlat a folyamat memoriajaban szamol, mint eddig: ez csak lazit, sosem tilt le senkit hibabol.
 */
export const CSUSZO_ABLAK_SZKRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
if now < 0 then
  local t = redis.call("TIME")
  now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
end
local window = tonumber(ARGV[2])
local max = tonumber(ARGV[3])
redis.call("ZREMRANGEBYSCORE", key, "-inf", now - window)
if redis.call("ZCARD", key) >= max then
  return 0
end
redis.call("ZADD", key, now, now .. "-" .. ARGV[4])
redis.call("PEXPIRE", key, window)
return 1
`

export type KorlatTar = {
  eval(
    script: string,
    numKeys: number,
    ...args: (string | number)[]
  ): Promise<unknown>
}

export const korlatTitok = (
  env: NodeJS.ProcessEnv = process.env,
): Buffer | null => {
  const titok = env.STOREFRONT_REVALIDATE_SECRET?.trim()
  return titok
    ? createHmac("sha256", titok).update("acropora:kirakat-korlat:v1").digest()
    : null
}

export const korlatKulcs = (
  titok: Buffer,
  nev: string,
  kulcs: string,
): string =>
  `acr:kirakat-korlat:${nev}:${createHmac("sha256", titok).update(kulcs).digest("hex")}`

const figyelmeztetve = new Map<string, number>()
const figyelmeztet = (nev: string, hiba: unknown) => {
  const most = Date.now()
  const utolso = figyelmeztetve.get(nev)
  if (utolso !== undefined && most - utolso < 10 * 60 * 1000) return
  figyelmeztetve.set(nev, most)
  console.warn(
    `[kirakat-korlat] a megosztott tar hibazott ("${nev}", ${hiba instanceof Error ? hiba.name : "hiba"}): ez a probalkozas memoriaban szamol`,
  )
}

/** A korlat egy megadott tarral (a teszt es a kornyezet kozos magja). */
export const megosztottKorlatTarral = (
  nev: string,
  opts: { max: number; ablakMs: number },
  tar: () => KorlatTar | null,
  titok: Buffer | null,
): SebessegKorlat => {
  const memoria = sebessegKorlat(opts)
  return {
    allow(kulcs, most) {
      const t = tar()
      if (!t || !titok) return memoria.allow(kulcs, most)
      return t
        .eval(
          CSUSZO_ABLAK_SZKRIPT,
          1,
          korlatKulcs(titok, nev, kulcs),
          most ?? -1,
          opts.ablakMs,
          opts.max,
          randomUUID(),
        )
        .then((valasz) => Number(valasz) === 1)
        .catch((hiba: unknown) => {
          figyelmeztet(nev, hiba)
          return memoria.allow(kulcs, most)
        })
    },
  }
}

let kliens: Redis | null | undefined
const tarAKornyezetbol = (): KorlatTar | null => {
  if (kliens === undefined) {
    const url = process.env.REDIS_URL?.trim()
    // offline sor nelkul: ha a Redis nem el, a parancs azonnal hibazik, es a korlat memoriaban szamol (nem var a keres)
    kliens = url
      ? new Redis(url, {
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
          connectTimeout: 2_000,
        })
      : null
    kliens?.on("error", () => undefined)
  }
  return kliens
}

/** A kirakat egy nevvel azonositott korlatja: `REDIS_URL` es titok mellett megosztott, kulonben memoriaban. */
export const megosztottKorlat = (
  nev: string,
  opts: { max: number; ablakMs: number },
): SebessegKorlat =>
  megosztottKorlatTarral(nev, opts, tarAKornyezetbol, korlatTitok())
