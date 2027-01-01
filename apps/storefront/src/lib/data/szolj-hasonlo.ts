"use server"

import { megosztottKorlat } from "@lib/data/megosztott-korlat"
import { headers } from "next/headers"

import { sdk } from "@lib/config"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { LOCALES } from "@lib/i18n/locale"
import { feliratkozasFejlec } from "@lib/util/feliratkozas-fejlec"
import {
  hirlevelLink,
  type HirlevelLinkAllapot,
  type HirlevelLinkFajta,
} from "@lib/util/hirlevel-link"
import {
  SZOLJ_LINK_UT,
  szoljFajtaOf,
  szoljFeliratkozas,
  type SzoljAllapot,
} from "@lib/util/szolj-hasonlo"

/** Latogatonkent (IP) ot feliratkozas tiz percenkent, ebben a kirakat-folyamatban (a hirlevel korlatja). */
const korlat = megosztottKorlat("szolj-hasonlo", {
  max: 5,
  ablakMs: 10 * 60 * 1000,
})

/**
 * "SZÓLJ, HA JÖN HASONLÓ" AZ ELADOTT DARAB LAPJAN (V2.4). A latogato cime a
 * Traefik `x-real-ip` fejlece, a hirlevel okabol (`hirlevel.ts`).
 */
export async function szoljFeliratkozasAkcio(
  _elozo: unknown,
  formData: FormData,
): Promise<SzoljAllapot> {
  const ip = (await headers()).get("x-real-ip")?.trim() || "ismeretlen"
  return szoljFeliratkozas(
    {
      email: String(formData.get("email") ?? ""),
      hozzajarul: formData.get("consent") === "on",
      termekId: String(formData.get("product_id") ?? ""),
      erkezesId: String(formData.get("arrival_id") ?? ""),
      ip,
      nyelv: LOCALES.find((l) => l === formData.get("locale")),
      // az urlap rejtett mezoje; ismeretlen ertek a fajt adja (a szerveroldali akcio nem hisz a kliensnek)
      fajta: szoljFajtaOf(formData.get("kind")),
    },
    {
      korlat,
      forditas: vevoiForditas,
      kuld: (torzs) =>
        sdk.client.fetch("/store/stock-alerts", {
          method: "POST",
          headers: feliratkozasFejlec(),
          body: torzs,
          cache: "no-store",
        }),
    },
  )
}

/** A levelben kuldott ket link lapja: a gomb megnyomasa kuldi a tokent a bolthoz (a hirlevel linkjeinek szabalyaval). */
export async function szoljLinkKuldes(
  fajta: HirlevelLinkFajta,
  token: string,
): Promise<HirlevelLinkAllapot> {
  if (fajta !== "megerosites" && fajta !== "leiratkozas")
    return { allapot: "ervenytelen" }
  return hirlevelLink(token, (torzs) =>
    sdk.client.fetch(SZOLJ_LINK_UT[fajta], {
      method: "POST",
      body: torzs,
      cache: "no-store",
    }),
  )
}
