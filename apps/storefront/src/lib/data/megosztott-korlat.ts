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

/**
 * A TAR VALASZANAK HATARIDEJE (barracuda, #1101): ha a Redis kapcsolodva van, de egy parancs megakad, a latogato kerese nem var ra, hanem
 * a probalkozas memoriaban szamol, mint egy hibanal. A szkript egy kis rendezett halmazon dolgozik, egy elo Redisnek ez boven eleg.
 */
export const TAR_HATARIDO_MS = 500

class TarHatarido extends Error {
  override name = "TarHatarido"
}

const hataridovel = <T>(igeret: Promise<T>, ms: number): Promise<T> => {
  let idozito: ReturnType<typeof setTimeout> | undefined
  const lejar = new Promise<never>((_, elutasit) => {
    idozito = setTimeout(() => elutasit(new TarHatarido()), ms)
  })
  return Promise.race([igeret, lejar]).finally(() => clearTimeout(idozito))
}

/** Egy elszamolt proba. A `visszaad` ott veszi vissza, ahol szamolt; elutasitott probanal nem tesz semmit, es sosem dob. */
export type Probalkozas = { szabad: boolean; visszaad(): Promise<void> }

/** Korlat, amelynek egy probaja vissza is adhato (a sikeres belepes ne fogyasszon). */
export type VisszavehetoKorlat = SebessegKorlat & {
  vesz(kulcs: string, most?: number): Promise<Probalkozas>
}

const ELUTASITVA: Probalkozas = { szabad: false, visszaad: async () => {} }

/** A legujabb proba visszavetele, mint a backend tarabol (`modules/rate-limit/store.ts`, `giveBack`). */
export const VISSZAADAS_SZKRIPT = `return redis.call("ZREMRANGEBYRANK", KEYS[1], -1, -1)`

/** A korlat egy megadott tarral (a teszt es a kornyezet kozos magja). */
export const megosztottKorlatTarral = (
  nev: string,
  opts: { max: number; ablakMs: number },
  tar: () => KorlatTar | null,
  titok: Buffer | null,
  hataridoMs: number = TAR_HATARIDO_MS,
): VisszavehetoKorlat => {
  const memoria = sebessegKorlat(opts)
  const memoriaban = (kulcs: string, most?: number): Probalkozas =>
    memoria.allow(kulcs, most)
      ? { szabad: true, visszaad: async () => memoria.visszaad(kulcs) }
      : ELUTASITVA
  const vesz = async (kulcs: string, most?: number): Promise<Probalkozas> => {
    const t = tar()
    if (!t || !titok) return memoriaban(kulcs, most)
    const tarKulcs = korlatKulcs(titok, nev, kulcs)
    try {
      const valasz = await hataridovel(
        t.eval(
          CSUSZO_ABLAK_SZKRIPT,
          1,
          tarKulcs,
          most ?? -1,
          opts.ablakMs,
          opts.max,
          randomUUID(),
        ),
        hataridoMs,
      )
      if (Number(valasz) !== 1) return ELUTASITVA
    } catch (hiba) {
      figyelmeztet(nev, hiba)
      return memoriaban(kulcs, most)
    }
    return {
      szabad: true,
      // egy elveszett visszaadas egy probaba kerul, nem a belepesbe
      visszaad: () =>
        hataridovel(t.eval(VISSZAADAS_SZKRIPT, 1, tarKulcs), hataridoMs).then(
          () => undefined,
          (hiba: unknown) => figyelmeztet(nev, hiba),
        ),
    }
  }
  return {
    vesz,
    allow: (kulcs, most) =>
      tar() && titok
        ? vesz(kulcs, most).then((proba) => proba.szabad)
        : memoria.allow(kulcs, most),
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
          // a megakadt parancsot az ioredis is eldobja, ne maradjon fuggoben a kliensben (a hatarido mar memoriara terelte)
          commandTimeout: TAR_HATARIDO_MS,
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
): VisszavehetoKorlat =>
  megosztottKorlatTarral(nev, opts, tarAKornyezetbol, korlatTitok())
