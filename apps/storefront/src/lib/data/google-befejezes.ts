import { BOLT_CIME, BOLT_KULCS } from "@lib/config"
import { boltKeres } from "@lib/util/bolt-keres"
import { aszfElfogadasTorzs } from "@lib/util/aszf"
import {
  GOOGLE_ALLAPOT_SUTI,
  GOOGLE_REGISZTRACIO_MP,
  GOOGLE_REGISZTRACIO_SUTI,
  type GoogleLepes,
  googleAllapotOlvas,
  googleKimenet,
  googleProfil,
  googleRegisztracioOlvas,
  googleRegisztracioSzoveg,
  googleVisszahivasParams,
  type GoogleEredmeny,
} from "@lib/util/google-login"
import { revalidateTag } from "next/cache"
import { cookies as nextCookies } from "next/headers"

import { getCacheTag, getCartId, setAuthToken } from "./cookies"

/**
 * A GOOGLE-BELEPES VEGE, A KIRAKATON (card 28d69de0, 2. szelet): a Google visszahivasa (`/{szegmens}/auth/google/callback?code&state`) ide jut, a vegeredmeny a belepo oldal `?google=` jelzese. A SDK allapottarto hivasait
 * (`auth.callback`, `auth.refresh`: a tokent egy kozos peldanyban tarolnak) NEM hasznaljuk: a hivasok a `boltKeres`-sel mennek, a tokent csak a sajat valaszukbol olvassuk, es a bongeszo sutijebe irjuk.
 *
 *  1. a `state` EGYEZIK a bongeszo kezdeskor kapott sutijevel (a visszahivast egy masik bongeszo / egy ravett link nem hasznalhatja: bejelentkezes-hamisitas ellen), a suti egyszer hasznalatos;
 *  2. a backend a code-ot tokenre cseri (`GET /auth/customer/google/callback`); 3. `POST /store/google-login/complete` (`create`: csak a regisztracios gombbol indult kor);
 *  4. a ket allapot, ami bejelentkeztet (`already`, `linked`, `created`): a frissitett, VEVOHOZ KOTOTT token (`POST /auth/token/refresh`) megy a sutibe, a kosar atkerul; uj fiokra az ASZF-elfogadas rogzul (a regisztracios
 *     oldal gombjan allt a mondat); a tobbi allapot nem ad belepest (nincs fiok, megerosito level megy, a level most nem mehet).
 */
/** A szegmens nyelve a levelekhez (3. szelet): az `en-hu` angol, minden mas magyar. */
const levelNyelv = (kozeg: string): "hu" | "en" =>
  kozeg === "en-hu" ? "en" : "hu"

/**
 * A HIBA LÉPÉSE A NAPLÓBAN (Balázs 2026-12-16 16:27 UTC: a belépés `?google=hiba`-val ért véget, és a route a négy-öt lehetséges okot
 * egy szóba vonta össze). A vevő továbbra is csak a `hiba` kimenetet látja; a szerver naplója megnevezi a LÉPÉST és a backend
 * állapotkódját. TITOK NINCS BENNE: a Google kódja (`code`), az állapot (`state`), a tokenek sosem kerülnek a naplóba, az üzenetből
 * pedig az e-mail-cím formájú részek ki vannak vágva, és a hossza korlátos.
 */
type Lepes = GoogleLepes

function naploHiba(
  lepes: Lepes,
  reszlet: {
    allapot?: number
    kod?: string
    uzenet?: string
    google?: string
  } = {},
): void {
  const tiszta = (reszlet.uzenet ?? "")
    .replace(/[^\s@]+@[^\s@]+/g, "<e-mail>")
    .slice(0, 200)
  console.warn(
    `[google-belepes] hiba lepes=${lepes}` +
      (reszlet.allapot !== undefined ? ` allapot=${reszlet.allapot}` : "") +
      (reszlet.kod ? ` kod=${reszlet.kod}` : "") +
      (reszlet.google ? ` google=${reszlet.google}` : "") +
      (tiszta ? ` uzenet="${tiszta}"` : ""),
  )
}

async function befejezes(
  kozeg: string,
  keres: URLSearchParams,
): Promise<GoogleBefejezesEredmeny> {
  const jar = await nextCookies()
  const allapot = googleAllapotOlvas(jar.get(GOOGLE_ALLAPOT_SUTI)?.value)
  // a suti egyszer hasznalatos: a visszahivas utan nincs ervenyes allapot
  jar.set(GOOGLE_ALLAPOT_SUTI, "", { maxAge: -1, path: "/" })
  const params = googleVisszahivasParams(keres)
  if (!allapot) {
    naploHiba("nincs-allapot-suti")
    return { kimenet: "hiba", lepes: "nincs-allapot-suti" }
  }
  if (allapot.kozeg !== kozeg) {
    naploHiba("kozeg-elter")
    return { kimenet: "hiba", lepes: "kozeg-elter" }
  }
  if ("hiba" in params) {
    // a Google `error` paramétere (pl. access_denied) nem titok: megnevezi, miért nem jött kód
    const google = keres.get("error")
    naploHiba("google-hiba-parameter", {
      ...(google && /^[a-z_]{1,40}$/.test(google) ? { google } : {}),
    })
    return { kimenet: "hiba", lepes: "google-hiba-parameter" }
  }
  if (params.state !== allapot.state) {
    naploHiba("state-elter")
    return { kimenet: "hiba", lepes: "state-elter" }
  }

  const cserelt = await boltKeres<{ token?: unknown }>({
    boltCime: BOLT_CIME,
    kulcs: BOLT_KULCS,
    ut: `/auth/customer/google/callback?${new URLSearchParams({ code: params.code, state: params.state })}`,
    method: "GET",
  })
  const token =
    cserelt.ok && typeof cserelt.adat?.token === "string"
      ? cserelt.adat.token
      : null
  if (!token) {
    naploHiba("kod-csere", cserelt.ok ? {} : cserelt)
    return {
      kimenet: "hiba",
      lepes: "kod-csere",
      ...(cserelt.ok ? {} : backendReszlet(cserelt)),
    }
  }
  const bearer = { authorization: `Bearer ${token}` }

  const vege = await boltKeres<{ status?: unknown }>({
    boltCime: BOLT_CIME,
    kulcs: BOLT_KULCS,
    ut: "/store/google-login/complete",
    method: "POST",
    headers: bearer,
    // a megerosito level es az ertesito a kirakat nyelven megy (3. szelet)
    body: { create: allapot.mod === "regisztracio", locale: levelNyelv(kozeg) },
  })
  if (!vege.ok) {
    naploHiba("complete", vege)
    return { kimenet: "hiba", lepes: "complete", ...backendReszlet(vege) }
  }
  const kimenet = googleKimenet(vege.adat?.status)
  if (kimenet === "nincs-fiok") {
    // NINCS FIOK: a vevo nem megy ujra a Google-hoz, a regisztracios nezet a Google nevevel es cimevel elotoltve nyilik (acrobot 75498). A token a rovid eletu, httpOnly sutiben var.
    const profil = googleProfil((vege.adat as { profile?: unknown }).profile)
    if (profil) {
      jar.set(
        GOOGLE_REGISZTRACIO_SUTI,
        googleRegisztracioSzoveg({ token, kozeg: allapot.kozeg, ...profil }),
        regisztracioSutiBeallitas(GOOGLE_REGISZTRACIO_MP),
      )
    }
    return { kimenet }
  }
  if (kimenet !== "ok") return { kimenet }
  return belepteto(vege.adat?.status, bearer)
}

/** A regisztracio-elotoltes sutije: httpOnly, rovid eletu, csak a sajat oldalaink kapjak. */
const regisztracioSutiBeallitas = (maxAge: number) =>
  ({
    maxAge,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  }) as const

/**
 * A BELEPES LEZARASA (`already`, `linked`, `created`): a frissitett, VEVOHOZ KOTOTT token a sutibe megy, uj fiokra az ASZF-elfogadas rogzul, a vendeg-kosar a belepett vevore kerul. A visszahivas es az
 * elotoltott regisztracio ugyanezt hivja: egy hely, hogy a ketto ne terhessen el.
 */
async function belepteto(
  allapot: unknown,
  bearer: { authorization: string },
): Promise<GoogleBefejezesEredmeny> {
  const frissitett = await boltKeres<{ token?: unknown }>({
    boltCime: BOLT_CIME,
    kulcs: BOLT_KULCS,
    ut: "/auth/token/refresh",
    method: "POST",
    headers: bearer,
  })
  const vevoToken =
    frissitett.ok && typeof frissitett.adat?.token === "string"
      ? frissitett.adat.token
      : null
  if (!vevoToken) {
    naploHiba("token-frissites", frissitett.ok ? {} : frissitett)
    return {
      kimenet: "hiba",
      lepes: "token-frissites",
      ...(frissitett.ok ? {} : backendReszlet(frissitett)),
    }
  }

  if (allapot === "created") {
    // az ASZF-elfogadas a regisztracios gomb mondatan allt; a bejelentkezes nem fugg tole (mint a jelszavas uton): a hiba nem dobja el a belepest
    const elfogadas = await boltKeres({
      boltCime: BOLT_CIME,
      kulcs: BOLT_KULCS,
      ut: "/store/customers/me/aszf-elfogadas",
      method: "POST",
      headers: { authorization: `Bearer ${vevoToken}` },
      body: aszfElfogadasTorzs(),
    })
    naplozHibat("aszf", elfogadas)
  }

  await setAuthToken(vevoToken)
  // route handler: az `updateTag` itt hibat dobna (csak szerver-akcioban el), az azonnali lejarat a ketargumentumu `revalidateTag` (mint a `payment-return`-ben)
  revalidateTag(await getCacheTag("customers"), { expire: 0 })
  // a vendeg-kosar a belepett vevore kerul (mint a jelszavas belepesnel); a kosar atvitele nem a belepes feltetele
  const kosarId = await getCartId()
  if (kosarId) {
    // ugyanaz az ut, amit a jelszavas belepes hiv (`sdk.store.cart.transferCart`)
    const atvitel = await boltKeres({
      boltCime: BOLT_CIME,
      kulcs: BOLT_KULCS,
      ut: `/store/carts/${encodeURIComponent(kosarId)}/customer`,
      method: "POST",
      headers: { authorization: `Bearer ${vevoToken}` },
      body: {},
    })
    naplozHibat("kosar-atvitel", atvitel)
    revalidateTag(await getCacheTag("carts"), { expire: 0 })
  }
  return { kimenet: "ok" }
}

/** A belepest nem megallito keresek hibaja a naploba (a lepes neve es a bolt allapotkodja, mas nem). */
const naplozHibat = (
  lepes: "aszf" | "kosar-atvitel",
  valasz: { ok: boolean; allapot?: number; kod?: string },
) => {
  if (!valasz.ok)
    console.error(
      `[google-login] ${lepes} failed: ${valasz.allapot ?? "no answer"} ${valasz.kod ?? ""}`.trim(),
    )
}

export type GoogleBefejezesEredmeny = {
  kimenet: GoogleEredmeny
  /** csak `hiba` kimenetnél: melyik lépés bukott (titok nélkül, zárt lista) */
  lepes?: GoogleLepes
  /** a backend lépéseinél (kód-csere, complete, token-frissítés): a backend HTTP állapotkódja és a hibakódja (`not_google`, `unexpected_typeerror`, ...), a címben */
  allapot?: number
  kod?: string
}

/** A backend hibájából a CÍMBE kerülhető rész: háromjegyű állapotkód és egy betű-alsóvonás hibakód (más nem: a cím nem hordozhat szabad szöveget). */
const backendReszlet = (valasz: {
  allapot?: number
  kod?: string
}): Pick<GoogleBefejezesEredmeny, "allapot" | "kod"> => ({
  ...(typeof valasz.allapot === "number" &&
  valasz.allapot >= 100 &&
  valasz.allapot <= 599
    ? { allapot: valasz.allapot }
    : {}),
  ...(valasz.kod && /^[a-z_]{1,60}$/.test(valasz.kod)
    ? { kod: valasz.kod }
    : {}),
})

/**
 * A GOOGLE-BELEPES VEGE A HIBA LEPESEVEL (acrobot 75404, 2026-12-16): a kirakat naplojat a flotta nem latja, Balazst pedig nem kuldjuk naplot olvasni, ezert a
 * route a bukott lepes NEVET a visszairanyitas cimebe is teszi. A kimenetet (`ok`, `hiba`, ...) az `googleBefejezes` adja tovabbra is.
 */
export const googleBefejezesLepessel = befejezes

export async function googleBefejezes(
  kozeg: string,
  keres: URLSearchParams,
): Promise<GoogleEredmeny> {
  return (await befejezes(kozeg, keres)).kimenet
}

/** A megerosito level linkje (`/{szegmens}/auth/google/megerosites?token=`): a TOKEN a hitelesito (a cim postaladajaba jutott), a backend ellenorzi es kapcsol. */
export async function googleMegerosites(
  token: string | null,
  kozeg: string,
): Promise<GoogleEredmeny> {
  if (!token || token.length > 2000) return "ervenytelen"
  const r = await boltKeres({
    boltCime: BOLT_CIME,
    kulcs: BOLT_KULCS,
    ut: "/store/google-login/confirm",
    method: "POST",
    // az osszekotes ertesitoje a megerosito oldal nyelven megy (3. szelet)
    body: { token, locale: levelNyelv(kozeg) },
  })
  if (r.ok) return "osszekotve"
  return r.allapot && r.allapot < 500 ? "ervenytelen" : "hiba"
}

/**
 * AZ ELOTOLTOTT REGISZTRACIO OLDALA (acrobot 75498): a sutibol a nev es a cim, a TOKEN nelkul. Nincs suti vagy ervenytelen: `null`, es a regisztracios nezet a regi utat mutatja (Google-gomb + ASZF).
 */
export async function googleElotolt(
  kozeg: string,
): Promise<{ email: string; first_name: string; last_name: string } | null> {
  const jar = await nextCookies()
  const r = googleRegisztracioOlvas(jar.get(GOOGLE_REGISZTRACIO_SUTI)?.value)
  if (!r || r.kozeg !== kozeg) return null
  return { email: r.email, first_name: r.first_name, last_name: r.last_name }
}

/** Az elotoltes eldobasa (a vevo nem kéri, vagy a fiok elkeszult): a suti torlese. */
export async function googleElotoltElvet(): Promise<void> {
  const jar = await nextCookies()
  jar.set(GOOGLE_REGISZTRACIO_SUTI, "", regisztracioSutiBeallitas(-1))
}

export type GoogleRegisztracioEredmeny =
  { ok: true } | { ok: false; hiba: "lejart" | "aszf" | "nev" | "hiba" }

/**
 * A REGISZTRACIO BEFEJEZESE A MEGLEVO GOOGLE-AZONOSSAGRA (acrobot 75498): az ASZF-pipa es a nev KOTELEZO (a szerver is megkoveteli, nem csak a bongeszo), a fiok a sutiben tartott tokennel jon letre
 * (`create: true`, a vevo nevevel), a CIM csak a Google-azonossagbol jon (a backend olvassa, az urlap nem adhat). Utana ugyanaz a lezaras, mint a visszahivasnal. A suti egyszer hasznalatos:
 * elfogadott vagy elutasitott kerelem utan torlodik, mert a token nem maradhat a bongeszoben.
 */
export async function googleRegisztracioBefejez(
  kozeg: string,
  urlap: { aszf: boolean; first_name: string; last_name: string },
): Promise<GoogleRegisztracioEredmeny> {
  const jar = await nextCookies()
  const r = googleRegisztracioOlvas(jar.get(GOOGLE_REGISZTRACIO_SUTI)?.value)
  if (!r || r.kozeg !== kozeg) return { ok: false, hiba: "lejart" }
  if (!urlap.aszf) return { ok: false, hiba: "aszf" }
  if (!urlap.first_name || !urlap.last_name) return { ok: false, hiba: "nev" }
  jar.set(GOOGLE_REGISZTRACIO_SUTI, "", regisztracioSutiBeallitas(-1))
  const bearer = { authorization: `Bearer ${r.token}` }
  const vege = await boltKeres<{ status?: unknown }>({
    boltCime: BOLT_CIME,
    kulcs: BOLT_KULCS,
    ut: "/store/google-login/complete",
    method: "POST",
    headers: bearer,
    body: {
      create: true,
      locale: levelNyelv(kozeg),
      first_name: urlap.first_name,
      last_name: urlap.last_name,
    },
  })
  if (!vege.ok) {
    naploHiba("complete", vege)
    return { ok: false, hiba: "hiba" }
  }
  if (googleKimenet(vege.adat?.status) !== "ok")
    return { ok: false, hiba: "hiba" }
  const kesz = await belepteto(vege.adat?.status, bearer)
  return kesz.kimenet === "ok" ? { ok: true } : { ok: false, hiba: "hiba" }
}
