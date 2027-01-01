"use server"

import { jelszokeresKorlat, latogatoKulcsa } from "@lib/data/belepesi-korlat"

import { sdk } from "@lib/config"
import { LOCALES } from "@lib/i18n/locale"
import {
  JELSZO_KERES_UT,
  UJ_JELSZO_UT,
  jelszoKeresBeallitas,
  jelszoVisszaallitasKeres,
  ujJelszoBeallit,
  type JelszoKeresAllapot,
  type UjJelszoAllapot,
} from "@lib/util/jelszo-visszaallitas"
import { vevoiAjtoFejlec } from "@lib/util/vevoi-ajto-fejlec"

/**
 * AZ ELFELEJTETT JELSZO URLAPJA (kartya 7bfca4eb). A latogatonkenti keret a `belepesi-korlat.ts`-ben all (a bolt cimenkent is
 * korlatoz); ha a latogato cime nem ismert, a kirakat nem szamol. A valasz altalanos: nem mondja meg, van-e fiok.
 */
export async function jelszoVisszaallitasAkcio(
  _elozo: unknown,
  formData: FormData,
): Promise<JelszoKeresAllapot | null> {
  return jelszoVisszaallitasKeres(
    {
      email: String(formData.get("email") ?? ""),
      kulcs: await latogatoKulcsa(),
      nyelv: LOCALES.find((l) => l === formData.get("locale")),
    },
    {
      korlat: jelszokeresKorlat,
      kuld: (torzs) =>
        sdk.client.fetch(
          JELSZO_KERES_UT,
          jelszoKeresBeallitas(torzs, vevoiAjtoFejlec()),
        ),
    },
  )
}

/**
 * AZ UJ JELSZO URLAPJA: a levelben kapott token a rejtett mezobol jon, a bolt egyszer, 15 percig fogadja el. A jelszavak es a
 * token nem mennek vissza az urlapra.
 */
export async function ujJelszoAkcio(
  _elozo: unknown,
  formData: FormData,
): Promise<UjJelszoAllapot | null> {
  return ujJelszoBeallit(
    {
      token: String(formData.get("token") ?? ""),
      jelszo: String(formData.get("password") ?? ""),
      jelszoUjra: String(formData.get("password_again") ?? ""),
    },
    {
      kuld: ({ token, password }) =>
        sdk.client.fetch(UJ_JELSZO_UT, {
          method: "POST",
          headers: { authorization: `Bearer ${token}` },
          body: { password },
          cache: "no-store",
        }),
    },
  )
}
