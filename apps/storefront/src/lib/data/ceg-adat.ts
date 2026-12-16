"use server"

import { BOLT_CIME, BOLT_KULCS } from "@lib/config"
import { megosztottKorlat } from "@lib/data/megosztott-korlat"
import { boltKeres } from "@lib/util/bolt-keres"
import {
  adoszamTorzs,
  CEGADAT_KORLAT,
  cegAdatValaszbol,
  type CegAdat,
} from "@lib/util/ceg-adat"
import { latogatoKulcs } from "@lib/util/vendeg-korlat"
import { createHash } from "node:crypto"
import { headers } from "next/headers"

import { getAuthHeaders } from "./cookies"

/** Latogatonkent (IP) percenkent nehany kereses, a megosztott tarban (a hirlevel es a vendeg-rendeleslap mintaja). */
const korlat = megosztottKorlat("ceg-adat", CEGADAT_KORLAT)

/**
 * A LATOGATO KULCSA A BOLTNAK (barracuda #1128): a bolt a kirakat szerverenek cimerol latja a hivast, ezert a vendeg-korlatja a latogato cimenek LENYOMATA (nem maga a cim: szemelyes adat), amit a kirakat tovabbit. A
 * bolt maga is korlatoz a kerest elkuldo cimre, es napi felso korlata van: a tovabbitott kulcs egy kozvetlen hivonak kitalalhato, de ez a ket korlat akkor is fogja.
 */
export const latogatoLenyomat = (ip: string): string =>
  createHash("sha256").update(ip).digest("hex").slice(0, 32)

/**
 * A CEG ADATAI AZ ADOSZAMBOL (acrobot 75504). Az adoszam alakjat es ellenorzo szamjegyet itt is megnezzuk (nincs hivas egy felig beirt vagy elgepelt szamra), a latogatot korlatozzuk (a bolt a kirakat
 * szerverenek cimerol latja a hivast, ezert a latogatonkenti korlat a kirakaton all), a hivas a bolt hatterehez megy, ami a sajat korlatait es gyorsitotarat tartja. A valasz csak `found` vagy `nincs`:
 * a kitoltes nem mondhat semmit a vevo szamarol, es a hiba (nem elerheto, foglalt) pontosan az kezzel kitoltott urlap.
 */
export async function cegAdatKereses(adoszam: string): Promise<CegAdat> {
  const torzs = adoszamTorzs(adoszam)
  if (!torzs) return { status: "nincs" }
  const kulcs = latogatoKulcs(await headers())
  if (kulcs !== null && !(await korlat.allow(kulcs))) return { status: "nincs" }
  const valasz = await boltKeres<unknown>({
    boltCime: BOLT_CIME,
    kulcs: BOLT_KULCS,
    ut: `/store/tax-lookup?${new URLSearchParams({ tax_number: torzs })}`,
    method: "GET",
    headers: {
      ...(await getAuthHeaders()),
      ...(kulcs !== null
        ? { "x-acropora-visitor": latogatoLenyomat(kulcs) }
        : {}),
    },
  })
  return valasz.ok ? cegAdatValaszbol(valasz.adat) : { status: "nincs" }
}
