"use server"

import { BOLT_CIME, BOLT_KULCS } from "@lib/config"
import { boltKeres } from "@lib/util/bolt-keres"
import { getBaseURL } from "@lib/util/env"
import { fiokCim, VISSZA_SUTI, visszaKulcsE } from "@lib/util/belepes-vissza"
import {
  GOOGLE_ALLAPOT_MP,
  GOOGLE_ALLAPOT_SUTI,
  googleAllapotSzoveg,
  googleCim,
  googleCimAllapota,
  googleKozegE,
  googleModE,
  googleNevek,
  googleVisszahivasCim,
} from "@lib/util/google-login"
import { cookies as nextCookies } from "next/headers"

import {
  googleElotoltElvet,
  googleMegerosites,
  googleRegisztracioBefejez,
} from "./google-befejezes"
import { redirect } from "next/navigation"

/**
 * A GOOGLE-GOMB: a szerver-muvelet, amit a belepo / regisztracios oldal gombja hiv (card 28d69de0, 2. szelet). A backend adja a Google bejelentkezo cimet (`POST /auth/customer/google`, a visszahivas cimevel); a bongeszo
 * egy rovid eletu, httpOnly sutiben megkapja a `state`-et es a modot (belepes / regisztracio), majd a Google-hoz iranyitjuk. A Google cime csak `https://accounts.google.com` lehet.
 */
export async function googleKezdes(formData: FormData): Promise<void> {
  const kozeg = formData.get("kozeg")
  const mod = formData.get("mod")
  if (!googleKozegE(kozeg) || !googleModE(mod)) redirect("/")
  // a REGISZTRACIOS gomb ugyanazt a pipat kapja, mint a jelszavas regisztracio (acrobot 73605: ugyanaz a szoveg, ugyanaz a rogzites): a bongeszo `required`-ja mellett a szerver is megkoveteli, mert a fiok letrehozasa ezen all
  if (mod === "regisztracio" && formData.get("aszf") !== "on")
    redirect(fiokCim(kozeg, formData.get("vissza"), "aszf"))
  const nyers = await boltKeres<{ location?: unknown }>({
    boltCime: BOLT_CIME,
    kulcs: BOLT_KULCS,
    ut: "/auth/customer/google",
    method: "POST",
    body: { callback_url: googleVisszahivasCim(getBaseURL(), kozeg) },
  })
  const cim = nyers.ok ? googleCim(nyers.adat?.location) : null
  const state = cim ? googleCimAllapota(cim) : null
  if (!cim || !state) redirect(fiokCim(kozeg, formData.get("vissza"), "hiba"))
  const jar = await nextCookies()
  jar.set(
    GOOGLE_ALLAPOT_SUTI,
    googleAllapotSzoveg({
      state,
      mod,
      kozeg,
      ...(mod === "regisztracio" ? { aszf: true as const } : {}),
    }),
    {
      maxAge: GOOGLE_ALLAPOT_MP,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    },
  )
  // ahonnan a vevo jott (kartya 125456f5): csak a zart lista kulcsa marad meg; egy korabbi probalkozase nem oroklodik
  const vissza = formData.get("vissza")
  jar.set(VISSZA_SUTI, visszaKulcsE(vissza) ? vissza : "", {
    maxAge: visszaKulcsE(vissza) ? GOOGLE_ALLAPOT_MP : -1,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  })
  redirect(cim)
}

/**
 * A MEGEROSITES GOMBJA (barracuda 73561): a level linkje csak a megerosito OLDALT nyitja (a GET nem ir semmit: a levelezo link-ellenorzoi a linket maguk is megnyitjak, ember nelkul), a fiok-osszekotes ennek a szerver-muveletnek a
 * POST-jara tortenik, a tokennel az urlap rejtett mezojeben. A kimenet a belepo oldalon, `?google=`.
 */
export async function googleMegerosit(formData: FormData): Promise<void> {
  const kozeg = formData.get("kozeg")
  const token = formData.get("token")
  if (!googleKozegE(kozeg)) redirect("/")
  const kimenet = await googleMegerosites(
    typeof token === "string" ? token : null,
    kozeg,
  )
  redirect(`/${kozeg}/account?google=${kimenet}`)
}

/** Be van-e kapcsolva a Google-belepes a backendben (a kulcsok es a kapcsolo): a gomb csak akkor latszik. Hiba / nincs valasz: nem latszik. */
export async function googleBeKapcsolva(): Promise<boolean> {
  const r = await boltKeres<{ enabled?: unknown }>({
    boltCime: BOLT_CIME,
    kulcs: BOLT_KULCS,
    ut: "/store/google-login",
    method: "GET",
  })
  return r.ok && r.adat?.enabled === true
}

/** Az elotoltott regisztracio urlapjanak allapota: a hiba kodja (a komponens fordit) es a beirt nevek, hogy egy hibas kuldes ne ejtse el oket. */
export type GoogleRegisztracioAllapot = {
  hiba: "aszf" | "nev"
  ertekek: { first_name: string; last_name: string }
} | null

/**
 * AZ ELOTOLTOTT GOOGLE-REGISZTRACIO GOMBJA (acrobot 75498): az ASZF-pipa es a nevek ellenorzese itt is megvan (a bongeszo `required`-ja nem allit meg egy kozvetlen POST-ot), a fiok a sutiben tartott
 * Google-azonossagra jon letre. A lejart suti a regi utra viszi a vevot (a Google-gomb + ASZF), a backend hibaja a `?google=hiba` jelzesre.
 */
export async function googleRegisztracioKuld(
  _elozo: GoogleRegisztracioAllapot,
  formData: FormData,
): Promise<GoogleRegisztracioAllapot> {
  const kozeg = formData.get("kozeg")
  if (!googleKozegE(kozeg)) redirect("/")
  const nevek = googleNevek(formData)
  const ertekek = {
    first_name: String(formData.get("first_name") ?? ""),
    last_name: String(formData.get("last_name") ?? ""),
  }
  if (!nevek) return { hiba: "nev", ertekek }
  const eredmeny = await googleRegisztracioBefejez(kozeg, {
    aszf: formData.get("aszf") === "on",
    ...nevek,
  })
  const vissza = formData.get("vissza")
  if (eredmeny.ok) redirect(fiokCim(kozeg, vissza))
  switch (eredmeny.hiba) {
    case "aszf":
    case "nev":
      return { hiba: eredmeny.hiba, ertekek }
    case "lejart":
      redirect(fiokCim(kozeg, vissza, "nincs-fiok"))
    default:
      redirect(fiokCim(kozeg, vissza, "hiba"))
  }
}

/** A vevo nem kéri az elotoltest (masik cimmel regisztral, vagy belep): a suti torlese, vissza a belepo oldalra. */
export async function googleElotoltElvetes(formData: FormData): Promise<void> {
  const kozeg = formData.get("kozeg")
  if (!googleKozegE(kozeg)) redirect("/")
  await googleElotoltElvet()
  redirect(fiokCim(kozeg, formData.get("vissza")))
}
