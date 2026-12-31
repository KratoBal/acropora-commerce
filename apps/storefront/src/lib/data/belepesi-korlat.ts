// NINCS `server-only` IMPORT, mint a `megosztott-korlat.ts`-ben: csak "use server" fajlok hivjak, es a specek is betoltik.
import { headers } from "next/headers"

import { latogatoCimKulcs } from "@lib/util/latogato-cim"
import { megosztottKorlat, type Probalkozas } from "./megosztott-korlat"

const PERC = 60 * 1000
const NAP = 24 * 60 * PERC

/**
 * A BELEPES, A REGISZTRACIO ES A JELSZOKERES LATOGATONKENTI KERETEI, egy helyen (acrobot 86689: a nyitas napjan egy irodabol vagy egy
 * mobilhalozatrol sok vevo lephet be egyszerre, ezek a szamok ezert kulon allithatok). A belepesnel CSAK A SIKERTELEN proba marad elszamolva:
 * igy a kozos cim mogotti vevok belepese nem fogyasztja egymas keretet. A bolt ezen felul cimenkent (e-mail) is szamol.
 */
export const BELEPESI_KORLAT = {
  /** sikertelen belepes egy latogatotol */
  belepesRovid: { max: 20, ablakMs: 10 * PERC },
  belepesNap: { max: 100, ablakMs: NAP },
  /** regisztracio egy latogatotol, a sikeres is */
  regisztracioRovid: { max: 10, ablakMs: 10 * PERC },
  regisztracioNap: { max: 50, ablakMs: NAP },
  /** az "Elfelejtett jelszo" kerese egy latogatotol: minden keres egy level a bolt egyetlen postafiokjabol, a rendelesek leveleivel kozos napi keretbol */
  jelszokeres: { max: 20, ablakMs: 10 * PERC },
  jelszokeresNap: { max: 100, ablakMs: NAP },
} as const

const belepesRovid = megosztottKorlat(
  "belepes-rovid",
  BELEPESI_KORLAT.belepesRovid,
)
const belepesNap = megosztottKorlat("belepes-nap", BELEPESI_KORLAT.belepesNap)
const regisztracioRovid = megosztottKorlat(
  "regisztracio-rovid",
  BELEPESI_KORLAT.regisztracioRovid,
)
const regisztracioNap = megosztottKorlat(
  "regisztracio-nap",
  BELEPESI_KORLAT.regisztracioNap,
)
const jelszokeres = megosztottKorlat(
  "jelszo-visszaallitas",
  BELEPESI_KORLAT.jelszokeres,
)
const jelszokeresNap = megosztottKorlat(
  "jelszo-visszaallitas-nap",
  BELEPESI_KORLAT.jelszokeresNap,
)
export const jelszokeresKorlat = {
  allow: async (kulcs: string) =>
    (await jelszokeres.allow(kulcs)) && (await jelszokeresNap.allow(kulcs)),
}

let szolt = -Infinity

/**
 * A latogato kulcsa a keres fejlecebol; null: nem szamolhato (`latogato-cim.ts`). Arrol hibasor megy, tiz percenkent legfeljebb egy, cim
 * nelkul: ha a proxy egyszer mindenkire a sajat atjaroja cimet adna, minden keret csendben kikapcsolna.
 */
export const latogatoKulcsa = async (): Promise<string | null> => {
  const kulcs = latogatoCimKulcs((await headers()).get("x-real-ip"))
  const most = Date.now()
  if (!kulcs && most - szolt >= 10 * PERC) {
    szolt = most
    console.error(
      "[belepes] a latogato cime nem szamolhato (az x-real-ip hianyzik vagy privat): ha a proxy mindenkire igy kuldi, a latogatonkenti keretek nem vednek",
    )
  }
  return kulcs
}

export type BelepesiProba = {
  szabad: boolean
  /** A belepes keretebol visszaadja ezt a probat; a regisztracioe marad. */
  visszaad(): Promise<void>
}

/** Egy proba a hivas ELOTT elszamolva. A regisztracio a belepes keretebol is fogyaszt. */
export async function belepesiProba(
  mod: "belepes" | "regisztracio",
): Promise<BelepesiProba> {
  const kulcs = await latogatoKulcsa()
  if (!kulcs) return { szabad: true, visszaad: async () => {} }
  const belepes = [belepesRovid, belepesNap]
  const keretek =
    mod === "belepes"
      ? belepes
      : [...belepes, regisztracioRovid, regisztracioNap]
  const probak: Probalkozas[] = []
  for (const keret of keretek) {
    const proba = await keret.vesz(kulcs)
    if (!proba.szabad) {
      // az elutasitott hivas egyik keretbol sem fogyaszt
      await Promise.all(probak.map((p) => p.visszaad()))
      return { szabad: false, visszaad: async () => {} }
    }
    probak.push(proba)
  }
  return {
    szabad: true,
    visszaad: async () => {
      await Promise.all(
        probak.slice(0, belepes.length).map((p) => p.visszaad()),
      )
    },
  }
}
