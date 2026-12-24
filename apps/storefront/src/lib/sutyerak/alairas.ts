import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"

/**
 * KI KERDEZ SUTYERAKTOL (kartya 99a83bee), csak szerveren. KET ALAIRAS, egy titokbol (`STOREFRONT_REVALIDATE_SECRET`, a kirakat es a bolt hattere is ismeri), sajat cimkevel:
 *
 *  1. A VENDEG SUTIJE: egy veletlen azonosito es az alairasa. Alairas nelkul a vendeg maga irhatna bele ujat, es a tiz kerdese sosem fogyna el. A suti csak az ELSO KERDESNEL
 *     jon letre, tehat aki nem kerdez, nem kapja meg; semmi mast nem tud, mint hogy ugyanaz a bongeszo kerdez.
 *  2. A HATTERNEK KULDOTT FEJLEC: a vendeg azonositoja, a latogato cimenek lenyomata es az ido. A publikalhato kulcs nyilvanos, ezert a hatter csak ezzel fogad kerdest.
 *     A masik oldal: `apps/backend/src/workflows/utils/sutyerak/storefront-signature.ts`; a ket app nem importalhatja egymast, a spec ugyanazt a rogzitett erteket tartja.
 */
export const SUTYERAK_SUTI = "_acropora_sutyerak"
export const SUTYERAK_FEJLEC = "x-acropora-sutyerak"
/** 90 nap: ennyi a leghosszabb ido, amig az adminban egy vendeg kerdese szamithat (`SUTYERAK_GUEST_DAYS_MAX`). */
export const SUTYERAK_SUTI_MP = 90 * 24 * 60 * 60

export const sutyerakTitok = (
  env: NodeJS.ProcessEnv = process.env,
): string | null => env.STOREFRONT_REVALIDATE_SECRET?.trim() || null

const alair = (titok: string, cimke: string, szoveg: string): string =>
  createHmac("sha256", createHmac("sha256", titok).update(cimke).digest("hex"))
    .update(szoveg)
    .digest("hex")

const VENDEG = "domain:acropora-sutyerak-vendeg:v1"
const KERES = "domain:acropora-sutyerak:v1"

export const ujVendeg = (): string => randomBytes(16).toString("hex")

export const vendegSuti = (titok: string, vendeg: string): string =>
  `${vendeg}.${alair(titok, VENDEG, vendeg)}`

/** A vendeg azonositoja a sutibol; `null`: nincs suti, vagy nem mi irtuk. */
export function vendegSutibol(
  titok: string,
  suti: string | undefined,
): string | null {
  const vendeg = suti?.split(".")[0] ?? ""
  if (!suti || !/^[a-f0-9]{32}$/.test(vendeg)) return null
  const jo = Buffer.from(vendegSuti(titok, vendeg))
  const kapott = Buffer.from(suti)
  return jo.length === kapott.length && timingSafeEqual(jo, kapott)
    ? vendeg
    : null
}

export const keresFejlec = (
  titok: string,
  vendeg: string,
  cimLenyomat: string,
  most: number = Date.now(),
): string => {
  const szoveg = `${Math.floor(most / 1000)}.${vendeg}.${cimLenyomat}`
  return `${szoveg}.${alair(titok, KERES, szoveg)}`
}
